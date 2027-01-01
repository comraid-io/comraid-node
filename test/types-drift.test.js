import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

import * as sdk from "../src/index.js";

const declarations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/index.d.ts");

// Set by the constructor for the resources to share; not part of the public surface.
const INTERNAL = new Set(["client.transport"]);

const program = ts.createProgram([declarations], { strict: true, target: ts.ScriptTarget.ES2022, types: [] });
const checker = program.getTypeChecker();
const moduleSymbol = checker.getSymbolAtLocation(program.getSourceFile(declarations));

/** Every method and resource declared on `type`, as dotted names. */
function declared(type, prefix, names = []) {
	for (const property of type.getProperties()) {
		if (property.name === "prototype") continue;
		const name = `${prefix}.${property.name}`;
		const propertyType = checker.getTypeOfSymbol(property);
		if (propertyType.getCallSignatures().length > 0) {
			names.push(name);
		} else if (propertyType.getProperties().length > 0 && propertyType.flags & ts.TypeFlags.Object) {
			names.push(name);
			declared(propertyType, name, names);
		}
	}
	return names;
}

/** The same walk over the real objects: own members plus class prototype methods. */
function actual(value, prefix, names = []) {
	const keys = new Set(Object.keys(value));
	for (let proto = Object.getPrototypeOf(value); proto && proto !== Object.prototype && proto !== Function.prototype; proto = Object.getPrototypeOf(proto)) {
		for (const key of Object.getOwnPropertyNames(proto)) if (key !== "constructor") keys.add(key);
	}
	for (const key of keys) {
		const name = `${prefix}.${key}`;
		const member = value[key];
		if (INTERNAL.has(name)) continue;
		if (typeof member === "function") {
			names.push(name);
		} else if (member && typeof member === "object") {
			names.push(name);
			actual(member, name, names);
		}
	}
	return names;
}

function assertSame(runtimeNames, declaredNames) {
	const missing = runtimeNames.filter((name) => !declaredNames.includes(name)).sort();
	const extra = declaredNames.filter((name) => !runtimeNames.includes(name)).sort();
	assert.deepEqual({ missing, extra }, { missing: [], extra: [] }, `Without a type: ${missing.join(", ") || "none"}. Typed but absent: ${extra.join(", ") || "none"}.`);
}

const exportSymbols = checker.getExportsOfModule(moduleSymbol);

test("index.d.ts declares every named export, and no other values", () => {
	const values = exportSymbols
		.map((symbol) => (symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol))
		.filter((symbol) => symbol.flags & ts.SymbolFlags.Value)
		.map((symbol) => symbol.name);
	assertSame(Object.keys(sdk), values);
});

test("index.d.ts declares every resource and method on the client, and no others", () => {
	const classSymbol = exportSymbols.find((symbol) => symbol.name === "ComRaid");
	const instance = checker.getDeclaredTypeOfSymbol(classSymbol);
	const statics = checker.getTypeOfSymbol(classSymbol);
	assertSame(
		[
			...actual(new sdk.ComRaid({ apiKey: "cr_sk_test" }), "client"),
			...actual({ identity: sdk.ComRaid.identity }, "ComRaid"),
		],
		[...declared(instance, "client"), ...declared(statics, "ComRaid")],
	);
});

test("index.d.ts declares the members of the exported helpers and classes", () => {
	const type = (name) => checker.getTypeOfSymbol(exportSymbols.find((symbol) => symbol.name === name));
	assertSame(actual(sdk.identity, "identity"), declared(type("identity"), "identity"));
	const transport = exportSymbols.find((symbol) => symbol.name === "FetchTransport");
	const resolved = transport.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(transport) : transport;
	const methods = Object.getOwnPropertyNames(sdk.FetchTransport.prototype).filter((key) => key !== "constructor");
	const typed = checker.getDeclaredTypeOfSymbol(resolved).getProperties().map((property) => property.name);
	assert.deepEqual(methods.filter((name) => !typed.includes(name)), [], "FetchTransport methods without a type");
});

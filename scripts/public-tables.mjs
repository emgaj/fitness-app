// Lists the tables and views in the `public` schema, read from the generated Supabase types.
// CI fails when src/db/database.types.ts is out of date, so the list can be trusted there.
// Anything unexpected throws: an empty or partial list would make a completeness check pass
// for no reason (scripts/rls-check.mjs compares its registry with this list).

import ts from "typescript";

/**
 * @param {string} source text of src/db/database.types.ts
 * @returns {string[]} names under `public` -> `Tables` and `Views`
 */
export function listPublicRelations(source) {
  const file = ts.createSourceFile("database.types.ts", source, ts.ScriptTarget.Latest);
  const database = file.statements.find(
    (statement) => ts.isTypeAliasDeclaration(statement) && statement.name.text === "Database",
  );
  if (!database) throw new Error("database.types.ts: no `Database` type found");

  const publicSchema = memberType(database.type, "public", "Database");
  const tables = relationNames(memberType(publicSchema, "Tables", "Database.public"), "Database.public.Tables");
  const views = relationNames(memberType(publicSchema, "Views", "Database.public"), "Database.public.Views");
  if (tables.length === 0) throw new Error("database.types.ts: `Database.public.Tables` lists no tables");

  return [...tables, ...views];
}

function memberType(node, name, path) {
  const member = ts.isTypeLiteralNode(node)
    ? node.members.find((candidate) => ts.isPropertySignature(candidate) && propertyName(candidate) === name)
    : undefined;
  if (!member?.type) throw new Error(`database.types.ts: no \`${name}\` block found in \`${path}\``);
  return member.type;
}

function relationNames(node, path) {
  // The generator writes an empty block as `{ [_ in never]: never }`.
  if (ts.isMappedTypeNode(node) && node.typeParameter.constraint?.kind === ts.SyntaxKind.NeverKeyword) return [];

  const names = ts.isTypeLiteralNode(node) ? node.members.map(propertyName) : [undefined];
  if (names.includes(undefined)) {
    throw new Error(`database.types.ts: \`${path}\` is not a plain list of names`);
  }
  return names;
}

function propertyName(member) {
  if (!ts.isPropertySignature(member)) return undefined;
  return ts.isIdentifier(member.name) || ts.isStringLiteral(member.name) ? member.name.text : undefined;
}

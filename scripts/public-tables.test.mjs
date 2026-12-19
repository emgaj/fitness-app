import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { listPublicRelations } from "./public-tables.mjs";

const EMPTY = "{ [_ in never]: never }";
const relations = (...names) => `{ ${names.map((name) => `${name}: { Row: { id: string } };`).join(" ")} }`;
const schema = ({ tables = relations("profiles"), views = EMPTY } = {}) =>
  `{ Tables: ${tables}; Views: ${views}; Enums: ${EMPTY}; }`;
const types = (publicSchema, otherSchema = schema({ tables: EMPTY })) =>
  `export type Database = { graphql_public: ${otherSchema}; public: ${publicSchema}; };`;

describe("listPublicRelations: names in the public schema", () => {
  it("reads the real generated file", () => {
    const source = readFileSync(path.join(import.meta.dirname, "../src/db/database.types.ts"), "utf8");

    expect(listPublicRelations(source)).toEqual(
      expect.arrayContaining(["day_proposals", "profiles", "trainers", "videos"]),
    );
  });

  it("returns an added table", () => {
    const source = types(schema({ tables: relations("profiles", "session_logs") }));

    expect(listPublicRelations(source)).toEqual(["profiles", "session_logs"]);
  });

  it("returns an added view together with the tables", () => {
    const source = types(schema({ views: relations("weekly_summary") }));

    expect(listPublicRelations(source)).toEqual(["profiles", "weekly_summary"]);
  });

  it("accepts the generator's empty form for views", () => {
    expect(listPublicRelations(types(schema()))).toEqual(["profiles"]);
  });

  it("returns a name that needs quotes", () => {
    expect(listPublicRelations(types(schema({ tables: relations('"odd-name"') })))).toEqual(["odd-name"]);
  });

  it("ignores names in another schema", () => {
    const other = schema({ tables: relations("other_table"), views: relations("other_view") });

    expect(listPublicRelations(types(schema(), other))).toEqual(["profiles"]);
  });
});

describe("listPublicRelations: a structure it does not know", () => {
  it.each([
    ["an empty file", "", /Database/],
    ["a file without the Database type", `type Other = { public: ${schema()} };`, /Database/],
    ["no public schema", `type Database = { graphql_public: ${schema()} };`, /public/],
    ["no Tables block", types(`{ Views: ${EMPTY} }`), /Tables/],
    ["no Views block", types(`{ Tables: ${relations("profiles")} }`), /Views/],
    ["an empty Tables block", types(schema({ tables: EMPTY })), /no tables/],
    ["a Tables block without members", types(schema({ tables: "{}" })), /no tables/],
    ["a Tables block that refers to another type", types(schema({ tables: "PublicTables" })), /Tables/],
    ["a mapped Views block that is not empty", types(schema({ views: "{ [_ in Names]: Row }" })), /Views/],
    ["a computed name among the tables", types(schema({ tables: "{ profiles: Row; [key: string]: Row }" })), /Tables/],
  ])("throws for %s", (_name, source, message) => {
    expect(() => listPublicRelations(source)).toThrow(message);
  });
});

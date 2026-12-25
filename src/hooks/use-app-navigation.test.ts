/// <reference types="node" />
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { routes } from "./use-app-navigation";
import {
  ALWAYS_REGISTERED_ROUTES,
  GUEST_ONLY_ROUTES,
} from "@/lib/navigation-back";

const appDirectory = path.resolve(__dirname, "../app");
const screenRoutes = (
  fs.readdirSync(appDirectory, { recursive: true }) as string[]
)
  .map((file) => file.split(path.sep).join("/"))
  .filter(
    (file) =>
      file.endsWith(".tsx") &&
      !path.basename(file).startsWith("+") &&
      path.basename(file) !== "_layout.tsx",
  )
  .map((file) => file.slice(0, -4))
  .sort();

function collectRegistrations(file: string, navigator: "Stack" | "Tabs") {
  const source = ts.createSourceFile(
    file,
    fs.readFileSync(path.join(appDirectory, file), "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const registrations = new Map<
    string,
    { guards: string[]; options: string }
  >();
  function visit(node: ts.Node, guards: string[] = []) {
    if (
      ts.isJsxElement(node) &&
      node.openingElement.tagName.getText(source) === `${navigator}.Protected`
    ) {
      const guard = node.openingElement.attributes.properties.find(
        (attribute) =>
          ts.isJsxAttribute(attribute) &&
          attribute.name.getText(source) === "guard",
      );
      if (
        guard &&
        ts.isJsxAttribute(guard) &&
        guard.initializer &&
        ts.isJsxExpression(guard.initializer) &&
        guard.initializer.expression
      ) {
        guards = [...guards, guard.initializer.expression.getText(source)];
      }
    }
    if (
      ts.isJsxSelfClosingElement(node) &&
      node.tagName.getText(source) === `${navigator}.Screen`
    ) {
      const name = node.attributes.properties.find(
        (attribute) =>
          ts.isJsxAttribute(attribute) &&
          attribute.name.getText(source) === "name",
      );
      const options = node.attributes.properties.find(
        (attribute) =>
          ts.isJsxAttribute(attribute) &&
          attribute.name.getText(source) === "options",
      );
      if (
        name &&
        ts.isJsxAttribute(name) &&
        name.initializer &&
        ts.isStringLiteral(name.initializer)
      ) {
        expect(registrations.has(name.initializer.text)).toBe(false);
        registrations.set(name.initializer.text, {
          guards,
          options: options?.getText(source) ?? "",
        });
      }
    }
    ts.forEachChild(node, (child) => visit(child, guards));
  }
  visit(source);
  return registrations;
}

const registrations = collectRegistrations("_layout.tsx", "Stack");
const tabRegistrations = collectRegistrations("(tabs)/_layout.tsx", "Tabs");
// Derived from the same constants the navigation helpers use, so the guard
// structure and the reachability logic cannot drift apart.
const publicRoutes = new Set(
  ALWAYS_REGISTERED_ROUTES.map((route) => route.slice(1)).filter(Boolean),
);
const guestRoutes = new Set(GUEST_ONLY_ROUTES.map((route) => route.slice(1)));

describe("route guard constants", () => {
  it("keeps the guard constants aligned with the mounted routes", () => {
    for (const route of guestRoutes) {
      expect(registrations.get(route)?.guards).toEqual(["!authenticated"]);
    }
    for (const route of publicRoutes) {
      expect(registrations.get(route)?.guards).toEqual([]);
    }
  });
});

describe("use-app-navigation routing table", () => {
  it("defines valid routes for all registered screen keys", () => {
    const keys = Object.keys(routes);
    expect(keys.length).toBeGreaterThanOrEqual(80);

    for (const [screenKey, route] of Object.entries(routes)) {
      expect(typeof route).toBe("string");
      expect(route.startsWith("/")).toBe(true);
      expect(screenKey.trim().length).toBeGreaterThan(0);
    }
  });

  it("includes key profile, player, and auth routes", () => {
    expect(routes.PlayerProfile).toBe("/playerprofilescreen");
    expect(routes.EditUserProfile).toBe("/edituserprofilescreen");
    expect(routes.SinglePlayerProfile).toBe("/singleplayerprofilescreen");
    expect(routes.UserProfile).toBe("/(tabs)/profile");
    expect(routes.Login).toBe("/auth/login");
    expect(routes.SignUp).toBe("/auth/signup");
    expect(routes.Home).toBe("/(tabs)/home");
    expect(routes.AdminReports).toBe("/adminreportsscreen");
    expect(routes.ManageGrounds).toBe("/managegroundsscreen");
  });

  it("resolves every navigation target and registered screen to an existing route", () => {
    for (const route of Object.values(routes)) {
      expect(
        fs.existsSync(path.join(appDirectory, `${route.slice(1)}.tsx`)),
      ).toBe(true);
    }
    for (const name of registrations.keys()) {
      const file = name === "(tabs)" ? "(tabs)/_layout.tsx" : `${name}.tsx`;
      expect(fs.existsSync(path.join(appDirectory, file))).toBe(true);
    }
    expect([...tabRegistrations.keys()].sort()).toEqual(
      screenRoutes
        .filter((route) => route.startsWith("(tabs)/"))
        .map((route) => route.slice("(tabs)/".length))
        .sort(),
    );
  });

  it.each(screenRoutes)(
    "registers %s with the correct access guards and a default export",
    (name) => {
      const isTab = name.startsWith("(tabs)/");
      const registration = isTab
        ? tabRegistrations.get(name.slice("(tabs)/".length))
        : registrations.get(name);
      expect(registration).toBeDefined();
      const guards = isTab
        ? [
            ...(registrations.get("(tabs)")?.guards ?? []),
            ...(registration?.guards ?? []),
          ]
        : registration?.guards;
      const expectedGuards = publicRoutes.has(name)
        ? []
        : guestRoutes.has(name)
          ? ["!authenticated"]
          : ["authenticated"];
      expect(guards).toEqual(expectedGuards);

      const source = ts.createSourceFile(
        `${name}.tsx`,
        fs.readFileSync(path.join(appDirectory, `${name}.tsx`), "utf8"),
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX,
      );
      const hasDefault = source.statements.some((statement) => {
        if (ts.isExportAssignment(statement)) return !statement.isExportEquals;
        if (
          ts.isExportDeclaration(statement) &&
          statement.exportClause &&
          ts.isNamedExports(statement.exportClause)
        ) {
          return statement.exportClause.elements.some(
            (element) => element.name.text === "default",
          );
        }
        return (
          ts.canHaveModifiers(statement) &&
          Boolean(
            ts
              .getModifiers(statement)
              ?.some(
                (modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword,
              ),
          )
        );
      });
      expect(hasDefault).toBe(true);
    },
  );

  it.each([true, false])(
    "defers route registration while session loading is %s",
    (isLoading) => {
      const source = ts.createSourceFile(
        "_layout.tsx",
        fs.readFileSync(path.join(appDirectory, "_layout.tsx"), "utf8"),
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX,
      );
      const navigator = source.statements.find(
        (statement) =>
          ts.isFunctionDeclaration(statement) &&
          statement.name?.text === "RootNavigator",
      );
      expect(navigator).toBeDefined();
      const compiled = ts.transpileModule(navigator!.getText(source), {
        compilerOptions: {
          jsx: ts.JsxEmit.React,
          target: ts.ScriptTarget.ES2022,
        },
      }).outputText;
      const createElement = jest.fn(
        (type: unknown, props: unknown, ...children: unknown[]) => ({
          type,
          props,
          children,
        }),
      );
      const render = new Function(
        "useAuthSession",
        "useSegments",
        "useGlobalSearchParams",
        "useRouter",
        "useState",
        "useEffect",
        "useTheme",
        "React",
        "View",
        "ActivityIndicator",
        "Stack",
        "DeepLinkHandler",
        "BrandLogo",
        "HardwareBackGuard",
        "TermsAcceptanceGate",
        "__DEV__",
        `${compiled}; return RootNavigator();`,
      );
      const result = render(
        () => ({ isLoading, session: { user: { id: "test-user" } } }),
        () => ["findvenuescreen"],
        () => ({}),
        () => ({}),
        (initial: () => boolean) => [initial()],
        jest.fn(),
        () => ({ colors: { accent: "#00f" } }),
        { createElement },
        "View",
        "ActivityIndicator",
        { Screen: "Screen", Protected: "Protected" },
        "DeepLinkHandler",
        "BrandLogo",
        "HardwareBackGuard",
        'TermsAcceptanceGate',
        true,
      );
      if (isLoading) {
        expect(result).not.toBeNull();
        expect(
          createElement.mock.calls.some(
            ([type]) => type === "ActivityIndicator",
          ),
        ).toBe(true);
        expect(
          createElement.mock.calls.some(([type]) => type === "Stack"),
        ).toBe(false);
      } else {
        expect(result).not.toBeNull();
        expect(
          createElement.mock.calls.some(([type]) => type === "DeepLinkHandler"),
        ).toBe(true);
      }
    },
  );

  it("parses the selected match schedule without accepting invalid dates or times", () => {
    const source = ts.createSourceFile(
      "creatematchscreen.tsx",
      fs.readFileSync(path.join(appDirectory, "creatematchscreen.tsx"), "utf8"),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    const definitions = source.statements
      .filter(
        (statement) =>
          (ts.isFunctionDeclaration(statement) &&
            statement.name?.text === "parseStartsAt") ||
          (ts.isVariableStatement(statement) &&
            statement.declarationList.declarations.some((declaration) =>
              ["DATE_PATTERN", "TIME_PATTERN"].includes(
                declaration.name.getText(source),
              ),
            )),
      )
      .map((statement) => statement.getText(source))
      .join("\n");
    const compiled = ts.transpileModule(definitions, {
      compilerOptions: { target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const parse = new Function(`${compiled}; return parseStartsAt;`)() as (
      date: string,
      time: string,
    ) => Date | null;
    expect(parse("2026-11-17", "19:00")?.getTime()).toBe(
      new Date("2026-11-17T19:00:00").getTime(),
    );
    expect(parse("2028-02-29", "06:30")?.getTime()).toBe(
      new Date("2028-02-29T06:30:00").getTime(),
    );
    for (const [date, time] of [
      ["2026-02-29", "19:00"],
      ["2026-11-31", "19:00"],
      ["2026-11-17", "24:00"],
      ["2026-11-17", "17:90"],
      ["", "17:00"],
    ]) {
      expect(parse(date, time)).toBeNull();
    }
  });

  it("passes required IDs to detail and result destinations", () => {
    const requiredParams: Record<string, string> = {
      ChallengeDetail: "id",
      MatchDetails: "id",
      MatchResultSubmit: "matchId",
      BookGround: "id",
      Bracket: "id",
    };
    for (const file of screenRoutes) {
      const source = ts.createSourceFile(
        `${file}.tsx`,
        fs.readFileSync(path.join(appDirectory, `${file}.tsx`), "utf8"),
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX,
      );
      function visit(node: ts.Node) {
        if (
          ts.isCallExpression(node) &&
          ts.isPropertyAccessExpression(node.expression) &&
          node.expression.name.text === "navigate"
        ) {
          const [destination, params] = node.arguments;
          if (
            destination &&
            ts.isStringLiteral(destination) &&
            requiredParams[destination.text]
          ) {
            const keys =
              params && ts.isObjectLiteralExpression(params)
                ? params.properties.map((property) =>
                    property.name?.getText(source),
                  )
                : [];
            expect({ file, destination: destination.text, keys }).toEqual({
              file,
              destination: destination.text,
              keys: expect.arrayContaining([requiredParams[destination.text]]),
            });
          }
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
    }
  });

  it.each(["createpostmodalscreen", "searchfiltersmodalscreen"])(
    "presents %s as a protected modal",
    (name) => {
      expect(registrations.get(name)?.guards).toContain("authenticated");
      expect(registrations.get(name)?.options).toContain(
        "presentation: 'modal'",
      );
    },
  );

  it("keeps password recovery screens accessible even with a recovery session", () => {
    expect(registrations.get("auth/reset-password")?.guards).toEqual([]);
    expect(registrations.get("auth/forgot-password")?.guards).toEqual([]);
    expect(registrations.get("setnewpasswordscreen")?.guards).toEqual([]);
  });

  it("removes obsolete navigation keys", () => {
    for (const key of [
      "EmptyState",
      "FindPlayer",
      "LeaderboardView",
      "LeagueTable",
      "LiveScoresView",
      "Recruitment",
      "SettingsDashboard",
      "TeamChat",
    ]) {
      expect(routes[key as keyof typeof routes]).toBeUndefined();
    }
  });

  it("keeps the restored onboarding routes reachable", () => {
    expect(routes.RolesSelect).toBe("/rolesselectscreen");
    expect(routes.SetupProfile).toBe("/setupprofilescreen");
    expect(registrations.get("rolesselectscreen")?.guards).toEqual([
      "authenticated",
    ]);
    expect(registrations.get("setupprofilescreen")?.guards).toEqual([
      "authenticated",
    ]);
  });

  it("verifies that each route pattern adheres to standard Expo Router paths", () => {
    for (const route of Object.values(routes)) {
      expect(route).toMatch(/^\/(\([a-zA-Z0-9_-]+\)\/)?[a-zA-Z0-9_\-\/]+$/);
    }
  });
});

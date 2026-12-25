/**
 * Feature registry check (T-4101 D11).
 *   --validate-only                         registry rules (D10) over both portals
 *   --portal web|admin --router <path>      registry rules for that portal + route coverage in both directions
 * Paths resolve from the repo root (found by walking up to pnpm-workspace.yaml). Exit code 1 on any issue.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';

import {
  ADMIN_FEATURES,
  ADMIN_ROUTE_EXCLUSIONS,
  FEATURE_CATEGORIES,
  WEB_FEATURES,
  WEB_ROUTE_EXCLUSIONS,
  validateRegistry,
} from '../src/feature-registry/index.js';
import type { FeatureEntry, FeaturePortal, RouteExclusion } from '../src/feature-registry/index.js';

function repoRoot(): string {
  let dir = process.cwd();
  for (;;) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml'))) return dir;
    const up = dirname(dir);
    if (up === dir) return process.cwd();
    dir = up;
  }
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

interface RouterScan {
  allPaths: Set<string>;
  screenPaths: Set<string>;
  /** screen/any path -> permission literals found on the route and its ancestors */
  permsByPath: Map<string, Set<string>>;
}

function joinPath(parent: string, seg: string | undefined): string {
  if (seg === undefined) return parent;
  if (seg.startsWith('/')) return seg;
  const base = parent === '/' ? '' : parent;
  return `${base}/${seg}`;
}

const isStatic = (p: string) => !p.includes(':') && !p.includes('*');

function prop(obj: ts.ObjectLiteralExpression, name: string): ts.Expression | undefined {
  for (const p of obj.properties) {
    if (ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) && p.name.text === name) return p.initializer;
  }
  return undefined;
}

function jsxTagName(n: ts.Node): string | undefined {
  if (ts.isJsxSelfClosingElement(n)) return n.tagName.getText();
  if (ts.isJsxElement(n)) return n.openingElement.tagName.getText();
  return undefined;
}

function unwrap(e: ts.Expression): ts.Expression {
  let cur = e;
  while (ts.isParenthesizedExpression(cur)) cur = cur.expression;
  return cur;
}

function permissionsIn(node: ts.Node | undefined): string[] {
  const found: string[] = [];
  if (!node) return found;
  const visit = (n: ts.Node) => {
    const attrsHolder = ts.isJsxSelfClosingElement(n) ? n : ts.isJsxElement(n) ? n.openingElement : undefined;
    if (attrsHolder && attrsHolder.tagName.getText() === 'RequirePermission') {
      for (const a of attrsHolder.attributes.properties) {
        if (ts.isJsxAttribute(a) && a.name.getText() === 'permission' && a.initializer) {
          if (ts.isStringLiteral(a.initializer)) found.push(a.initializer.text);
          else if (ts.isJsxExpression(a.initializer) && a.initializer.expression && ts.isStringLiteralLike(a.initializer.expression)) {
            found.push(a.initializer.expression.text);
          }
        }
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(node);
  return found;
}

function scanRouter(file: string): RouterScan {
  const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const scan: RouterScan = { allPaths: new Set(), screenPaths: new Set(), permsByPath: new Map() };

  const addScreen = (path: string, perms: string[]) => {
    if (!isStatic(path)) return;
    scan.screenPaths.add(path);
    const set = scan.permsByPath.get(path) ?? new Set<string>();
    perms.forEach((p) => set.add(p));
    scan.permsByPath.set(path, set);
  };

  const walk = (routes: ts.ArrayLiteralExpression, parent: string, parentPerms: string[]) => {
    for (const el of routes.elements) {
      if (!ts.isObjectLiteralExpression(el)) continue;
      const pathExpr = prop(el, 'path');
      const seg = pathExpr && ts.isStringLiteralLike(pathExpr) ? pathExpr.text : undefined;
      const full = joinPath(parent, seg);
      const elementExpr = prop(el, 'element');
      const perms = [...parentPerms, ...permissionsIn(elementExpr)];
      const isNavigate = elementExpr ? jsxTagName(unwrap(elementExpr)) === 'Navigate' : false;
      if (isStatic(full)) scan.allPaths.add(full);
      const childrenProp = prop(el, 'children');
      // The list may be handed to a function first: `children: companyPages([...])`.
      const childrenExpr = childrenProp && ts.isCallExpression(childrenProp) ? childrenProp.arguments[0] : childrenProp;
      const children = childrenExpr && ts.isArrayLiteralExpression(childrenExpr) ? childrenExpr : undefined;
      if (children) {
        walk(children, full, perms);
      } else if (!isNavigate) {
        // Leaf: an index route stands for its parent's path (full === parent when it has no path).
        addScreen(full, perms);
      }
    }
  };

  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n) && n.expression.getText() === 'createBrowserRouter') {
      const first = n.arguments[0];
      if (first && ts.isArrayLiteralExpression(first)) walk(first, '', []);
      return;
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return scan;
}

function checkPortal(portal: FeaturePortal, entries: FeatureEntry[], exclusions: RouteExclusion[], routerFile: string) {
  const problems: string[] = [];
  const warnings: string[] = [];
  const scan = scanRouter(routerFile);
  const excluded = new Set(exclusions.map((e) => e.path));
  const covered = new Map<string, FeatureEntry>();
  for (const e of entries) {
    if (e.route !== null) for (const r of [e.route, ...(e.aliasRoutes ?? [])]) covered.set(r, e);
  }
  let coveredCount = 0;
  const uncovered: string[] = [];
  for (const p of [...scan.screenPaths].sort()) {
    if (excluded.has(p)) continue;
    if (covered.has(p)) {
      coveredCount++;
      const entry = covered.get(p) as FeatureEntry;
      for (const perm of scan.permsByPath.get(p) ?? []) {
        if (!entry.allOf.includes(perm)) warnings.push(`warning: ${entry.id} (${p}) route requires "${perm}" but allOf does not list it`);
      }
    } else {
      uncovered.push(p);
      problems.push(`UNCOVERED_ROUTE ${p}: screen path has no registry entry. Add an entry in packages/shared/src/feature-registry/entries/${portal}/<area>.ts or a ROUTE_EXCLUSIONS line with a reason`);
    }
  }
  for (const e of entries) {
    if (e.status !== 'available' || e.route === null) continue;
    for (const r of [e.route, ...(e.aliasRoutes ?? [])]) {
      // A deep link (`/requests?new=1`, T-1812) is checked by its path; the query is the page's own business.
      if (!scan.allPaths.has(r.split('?')[0] as string)) problems.push(`STALE_ENTRY ${e.id}: route ${r} is not in the router`);
    }
  }
  return { problems, warnings, coveredCount, uncovered, screenCount: [...scan.screenPaths].filter((p) => !excluded.has(p)).length };
}

function main(): number {
  const root = repoRoot();
  const lines: string[] = [];
  let failed = false;
  const registries: Record<FeaturePortal, { entries: FeatureEntry[]; exclusions: RouteExclusion[] }> = {
    web: { entries: WEB_FEATURES, exclusions: WEB_ROUTE_EXCLUSIONS },
    admin: { entries: ADMIN_FEATURES, exclusions: ADMIN_ROUTE_EXCLUSIONS },
  };

  const validate = (portal: FeaturePortal) => {
    const issues = validateRegistry(registries[portal].entries, FEATURE_CATEGORIES);
    for (const i of issues) lines.push(`${portal}: ${i.code} ${i.entryId}: ${i.detail}`);
    if (issues.length) failed = true;
    return issues.length;
  };

  if (process.argv.includes('--validate-only')) {
    for (const portal of ['web', 'admin'] as const) {
      const n = validate(portal);
      lines.push(`${portal}: ${registries[portal].entries.length} entries, ${n} registry issue(s)`);
    }
  } else {
    const portal = arg('--portal') as FeaturePortal | undefined;
    const router = arg('--router');
    if ((portal !== 'web' && portal !== 'admin') || !router) {
      console.error('usage: check-feature-registry.ts --validate-only | --portal web|admin --router <path from repo root>');
      return 2;
    }
    const registryIssues = validate(portal);
    const { entries, exclusions } = registries[portal];
    const r = checkPortal(portal, entries, exclusions, resolve(root, router));
    lines.push(...r.problems, ...r.warnings);
    if (r.problems.length) failed = true;
    const planned = entries.filter((e) => e.status === 'planned').length;
    lines.push(
      `${portal}: ${entries.length} entries, ${r.coveredCount}/${r.screenCount} screen paths covered, ${planned} planned, ${registryIssues + r.problems.length} issue(s)`,
    );
    if (r.uncovered.length) lines.push(`uncovered: ${r.uncovered.join(' ')}`);
  }

  process.stdout.write(`${lines.join('\n')}\n`);
  return failed ? 1 : 0;
}

process.exit(main());

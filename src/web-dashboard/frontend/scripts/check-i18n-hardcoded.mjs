import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import ts from 'typescript';

const sourceRoot = path.resolve('src');
const visibleAttributes = new Set([
  'alt',
  'aria-description',
  'aria-label',
  'aria-valuetext',
  'description',
  'label',
  'placeholder',
  'title',
]);
const ignoredCopy = new Set([
  '&times;',
  'JOXSERVICE',
  'Najda',
  'نجدة',
  'AR',
  'EN',
  'aldalyabdh327@gmail.com',
  '📡 MongoDB',
]);
const pageFiles = new Map([
  ['Dashboard', new Set(['Dashboard.tsx', 'DashboardRouter.tsx', 'ResponderDashboard.tsx'])],
  ['Analytics', new Set(['AnalyticsPage.tsx'])],
  ['SOS Monitor', new Set(['SOSDashboard.tsx'])],
  ['Disaster Management', new Set([
    'DisasterManagement.tsx',
    'CreateDisasterForm.tsx',
    'EditDisasterForm.tsx',
    'DisasterDetailsModal.tsx',
  ])],
  ['Maps', new Set(['DisasterHeatMap.tsx', 'SOSHeatMapNew.tsx'])],
  ['Missing Persons', new Set(['MissingPersonsDashboard.tsx'])],
  ['Review Missing Reports', new Set(['AdminReviewDashboard.tsx'])],
  ['Verify Missing Reports', new Set(['MissingPersonVerificationPage.tsx'])],
  ['Advanced Reports', new Set(['ReportsDashboard.tsx'])],
  ['Incident Reports', new Set(['AdminIncidentReportsPage.tsx'])],
  ['Review Hazard Reports', new Set(['AdminHazardsPage.tsx'])],
  ['Road Reports', new Set(['AdminRoadReportsPage.tsx'])],
  ['Settings', new Set(['Settings.tsx'])],
  ['Shared admin shell', new Set(['MainLayout.tsx', 'Footer.tsx', 'LanguageSwitcher.tsx', 'NotificationBell.tsx'])],
]);
const findings = [];

function getPage(sourceFile) {
  const relativePath = path.relative(sourceRoot, sourceFile);
  const fileName = path.basename(sourceFile);
  for (const [page, files] of pageFiles) {
    if (files.has(fileName)) return page;
  }
  return null;
}

function isVisibleText(value) {
  return /[A-Za-z\u0600-\u06ff]{2,}/u.test(value.trim());
}

function addFinding(sourceFile, node, value) {
  const text = value.replace(/\s+/g, ' ').trim();
  if (!isVisibleText(text) || ignoredCopy.has(text)) return;
  const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
  const page = getPage(sourceFile.fileName);
  if (!page) return;
  findings.push({
    page,
    location: `${path.relative(process.cwd(), sourceFile.fileName)}:${line + 1}`,
    text,
  });
}

function collectStaticBranchText(sourceFile, node) {
  if (ts.isParenthesizedExpression(node)) {
    collectStaticBranchText(sourceFile, node.expression);
  } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    addFinding(sourceFile, node, node.text);
  } else if (ts.isConditionalExpression(node)) {
    collectStaticBranchText(sourceFile, node.whenTrue);
    collectStaticBranchText(sourceFile, node.whenFalse);
  }
}

function walkDirectory(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!['locales', 'node_modules', 'dist'].includes(entry.name)) walkDirectory(fullPath);
      continue;
    }

    if (!/\.(tsx|jsx)$/.test(entry.name) || !getPage(fullPath) ||
      /(^|[/\\])(test|tests|__tests__)([/\\]|$)/.test(fullPath)) {
      continue;
    }

    const sourceFile = ts.createSourceFile(
      fullPath,
      fs.readFileSync(fullPath, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      entry.name.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.JSX,
    );

    function visit(node) {
      if (ts.isJsxText(node)) {
        addFinding(sourceFile, node, node.text);
      } else if (ts.isJsxAttribute(node) && visibleAttributes.has(node.name.getText(sourceFile))) {
        if (node.initializer && ts.isStringLiteral(node.initializer)) {
          addFinding(sourceFile, node.initializer, node.initializer.text);
        } else if (node.initializer && ts.isJsxExpression(node.initializer) && node.initializer.expression) {
          collectStaticBranchText(sourceFile, node.initializer.expression);
        }
      } else if (ts.isJsxExpression(node) && node.expression) {
        collectStaticBranchText(sourceFile, node.expression);
      } else if (ts.isCallExpression(node)) {
        const callee = node.expression.getText(sourceFile);
        if (/^(toast(?:\.(?:success|error|loading|custom))?|alert|confirm|prompt|setError|setErrorMessage)$/.test(callee)) {
          const firstArgument = node.arguments[0];
          if (firstArgument) collectStaticBranchText(sourceFile, firstArgument);
        }
      } else if (ts.isPropertyAssignment(node)) {
        const propertyName = node.name.getText(sourceFile).replace(/^['"]|['"]$/g, '');
        if (visibleAttributes.has(propertyName)) {
          collectStaticBranchText(sourceFile, node.initializer);
        }
      }

      ts.forEachChild(node, visit);
    }

    visit(sourceFile);
  }
}

walkDirectory(sourceRoot);
findings.sort((left, right) =>
  left.page.localeCompare(right.page) || left.location.localeCompare(right.location));

if (findings.length === 0) {
  console.log('No hardcoded user-facing strings found in the staff pages.');
} else {
  console.error(`Found ${findings.length} potentially hardcoded user-facing string(s) in staff pages:`);
  const groupedFindings = new Map();
  for (const finding of findings) {
    const pageFindings = groupedFindings.get(finding.page) || [];
    pageFindings.push(finding);
    groupedFindings.set(finding.page, pageFindings);
  }
  for (const [page, pageFindings] of groupedFindings) {
    console.error(`\n${page} (${pageFindings.length}):`);
    for (const finding of pageFindings) {
      console.error(`- ${finding.location}: ${finding.text}`);
    }
  }
  process.exitCode = 1;
}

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
  'label',
  'placeholder',
  'title',
]);
const findings = [];

function isVisibleText(value) {
  return /[A-Za-z\u0600-\u06ff]{2,}/u.test(value.trim());
}

function addFinding(sourceFile, node, value) {
  const text = value.replace(/\s+/g, ' ').trim();
  if (!isVisibleText(text)) return;
  const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
  findings.push(`${path.relative(process.cwd(), sourceFile.fileName)}:${line + 1}: ${text}`);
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

    if (!/\.(tsx|jsx)$/.test(entry.name) || /(^|[/\\])(test|tests|__tests__)([/\\]|$)/.test(fullPath)) {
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
      }

      ts.forEachChild(node, visit);
    }

    visit(sourceFile);
  }
}

walkDirectory(sourceRoot);
findings.sort((left, right) => left.localeCompare(right));

if (findings.length === 0) {
  console.log('No hardcoded user-facing strings found.');
} else {
  console.error(`Found ${findings.length} potentially hardcoded user-facing string(s):`);
  for (const finding of findings) console.error(`- ${finding}`);
  process.exitCode = 1;
}

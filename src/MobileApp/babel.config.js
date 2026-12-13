const fs = require('node:fs');
const path = require('node:path');

const loadLocalEnvironment = () => {
  const envFile = path.join(__dirname, '.env');
  if (!fs.existsSync(envFile)) return;

  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || match[1].startsWith('#') || process.env[match[1]] !== undefined) continue;
    process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
};

loadLocalEnvironment();

const inlineMobileEnvironment = ({ types: t }) => ({
  name: 'inline-mobile-environment',
  visitor: {
    MemberExpression(expressionPath) {
      const { object, property, computed } = expressionPath.node;
      if (
        computed ||
        !t.isIdentifier(property) ||
        !t.isMemberExpression(object) ||
        !t.isIdentifier(object.object, { name: 'process' }) ||
        !t.isIdentifier(object.property, { name: 'env' }) ||
        !['REACT_NATIVE_API_BASE_URL', 'REACT_NATIVE_ENABLE_SLUDI_ESIGNET'].includes(property.name)
      ) {
        return;
      }

      expressionPath.replaceWith(t.stringLiteral(process.env[property.name] || ''));
    },
  },
});

module.exports = {
  presets: ['module:@react-native/babel-preset'],
  plugins: [
    inlineMobileEnvironment,
    'react-native-worklets/plugin',
  ],
};

import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: [
      'dist/**/*',
      'dev-dist/**/*',
      'node_modules/**/*',
      'public/wpushorg-sw.js',
      'DRAFT_firestore.rules',
    ],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];

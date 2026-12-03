module.exports = {
  preset: 'jest-expo',
  testMatch: ['<rootDir>/tests/**/*.jest.test.ts?(x)'],
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/app/**/_layout.tsx', '!src/**/*.d.ts'],
  coverageDirectory: 'coverage',
};

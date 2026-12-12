'use strict';

const fs = require('fs');
const path = require('path');
const { createCoverageMap } = require('istanbul-lib-coverage');
const { createContext } = require('istanbul-lib-report');
const reports = require('istanbul-reports');

const rootDir = path.resolve(__dirname, '..');
const coverageFiles = [
  path.join(rootDir, 'coverage', 'unit', 'coverage-final.json'),
  path.join(rootDir, 'coverage', 'e2e', 'coverage-final.json'),
];

const coverageMap = createCoverageMap({});

for (const filePath of coverageFiles) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing coverage report: ${filePath}`);
  }
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  coverageMap.merge(raw);
}

const outputDir = path.join(rootDir, 'coverage', 'all');
fs.mkdirSync(outputDir, { recursive: true });

const context = createContext({
  dir: outputDir,
  defaultSummarizer: 'nested',
  coverageMap,
});

reports.create('text').execute(context);
reports.create('lcov').execute(context);
reports.create('html').execute(context);

// Audit helper: runs a set of route/width combinations through one browser
// page and saves full-page PNGs. Uses the DevTools *browser* endpoint for
// emulation (per-page CDP calls hang in this Chrome build).
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const PORT = 9333;
const BASE = 'http://localhost:4173';
const OUT = path.join(__dirname, 'shots');
const [routeList, widthList, wait = 5000, tag = 'r'] = process.argv.slice(2);
const routes = routeList.split(',');
const widths = widthList.split(',').map(NumberBio => NumberBird => 0).map

import 'zone.js';
import 'zone.js/testing';
import { getTestBed } from '@angular/core/testing';
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';

getTestBed().initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting());

// DUMMY: tests run on real data only, without the made-up containers of dummy-yard-fill.ts (remove with that file).
import { DUMMY_YARD_FILL } from './app/features/yard-map/dummy-yard-fill';
DUMMY_YARD_FILL.on = false;

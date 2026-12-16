// Minimal test runner: gjs -m tests/run.js
import {tests} from './logic.test.js';
import System from 'system';

let failed = 0;
for (const [name, fn] of Object.entries(tests)) {
    try {
        fn();
        print(`ok   ${name}`);
    } catch (e) {
        failed++;
        print(`FAIL ${name}: ${e.message}`);
    }
}
print(`${Object.keys(tests).length - failed}/${Object.keys(tests).length} passed`);
System.exit(failed ? 1 : 0);

import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateExpression} from '../lib/calculator.js';
test('calculator respects precedence, signs, decimals, parentheses and percent',()=>{
 assert.equal(calculateExpression('2+3×4'),14);
 assert.equal(calculateExpression('(2+3)×4'),20);
 assert.equal(calculateExpression('35000 × 1%'),350);
 assert.equal(calculateExpression('1000÷4−25'),225);
 assert.equal(calculateExpression('0.1+0.2'),0.3);
 assert.equal(calculateExpression('1e3+2'),1002);
 assert.equal(calculateExpression('-3*-2'),6);
});
test('calculator rejects malformed or executable expressions and division by zero',()=>{
 for(const s of ['1/0','(2+3','1+','alert(1)','2 3x','1;2','1e999',''])assert.throws(()=>calculateExpression(s));
});

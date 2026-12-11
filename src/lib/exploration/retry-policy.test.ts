import {describe,expect,it} from 'vitest';
import {restartPlan,terminalExplorationError} from './retry-policy';
describe('exploration permanent errors stop the background chain',()=>{
 for(const status of [400,401,402,403,404])it(`Claude API ${status} is terminal`,()=>{
  expect(terminalExplorationError(`Claude API ${status}: unavailable request`)).toBe(true);
 });
 it('an HTTP 200 provider refusal is terminal',()=>expect(terminalExplorationError('Claude stop_reason=refusal: provider declined')).toBe(true));
 it('credit exhaustion is terminal',()=>expect(terminalExplorationError('Insufficient credit balance')).toBe(true));
 it('an unreadable result may use the bounded validation retry',()=>expect(terminalExplorationError('Unexpected token in JSON')).toBe(false));
 it('transient upstream failure is not a permanent denial',()=>expect(terminalExplorationError('Claude API 503: unavailable service')).toBe(false));
});describe('an explicit restart of a stopped summary',()=>{
 it('keeps the saved answers when the stop was a platform check, so no new model call is needed',()=>expect(restartPlan(2,'Invalid enum value. Expected high | medium | low, received moderate')).toEqual({generation:2,fresh:false}));
 it('opens a full attempt budget only after an account or provider refusal',()=>expect(restartPlan(2,'Claude API 400: Your credit balance is too low')).toEqual({generation:3,fresh:true}));
 it('a stop with no recorded attempt error keeps its generation',()=>expect(restartPlan(1,null)).toEqual({generation:1,fresh:false}));
});

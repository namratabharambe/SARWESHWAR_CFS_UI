import { apiError } from './task-store';

describe('apiError (user-facing wording)', () => {
  it('keeps a plain business message from the yard system', () => {
    expect(apiError({ status: 400, error: { message: 'Container MSCU1234567 is on hold.' } }, 'x')).toBe('Container MSCU1234567 is on hold.');
  });
  it('hides codes, system details and server errors', () => {
    expect(apiError({ status: 400, error: { message: 'OPERATOR_REQUIRED' } }, 'Select an operator.')).toBe('Select an operator.');
    expect(apiError({ status: 400, error: { title: 'One or more validation errors occurred.' } }, 'Please check the entered information.')).toBe('Please check the entered information.');
    expect(apiError({ status: 400, error: 'NullReferenceException at Foo.Bar()' }, 'Unable to load tasks.')).toBe('Unable to load tasks.');
    expect(apiError({ status: 500, error: { message: 'boom' } }, 'Unable to load tasks.')).toBe('Unable to load tasks. Please try again in a moment.');
    expect(apiError({ status: 0 })).toMatch(/No network connection/);
    expect(apiError({ status: 401 })).toMatch(/session has expired/);
  });
});

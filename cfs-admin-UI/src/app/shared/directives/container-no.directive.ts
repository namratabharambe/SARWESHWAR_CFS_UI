import { Directive, ElementRef, HostListener, inject } from '@angular/core';

/**
 * Keeps only what a container number may hold, in order: 4 letters, then 7 digits (ISO 6346, e.g. MSCU1234567).
 * Lower case becomes upper case; spaces, symbols, a digit among the first 4 characters, a letter among the last 7 and
 * anything past the 11th character are dropped.
 */
export function cleanContainerNo(value: string): string {
  let out = '';
  for (const ch of String(value ?? '').toUpperCase()) {
    if (out.length < 4) {
      if (/[A-Z]/.test(ch)) out += ch;
    } else if (out.length < 11) {
      if (/[0-9]/.test(ch)) out += ch;
    } else {
      break;
    }
  }
  return out;
}

/** On a container number input: typing or pasting anything other than 4 letters + 7 digits is not let in. */
@Directive({
  selector: 'input[appContainerNo]',
  standalone: true,
  host: { maxlength: '11', autocomplete: 'off', spellcheck: 'false', inputmode: 'text' },
})
export class ContainerNoDirective {
  private readonly el = inject(ElementRef<HTMLInputElement>);

  @HostListener('input')
  public onInput(): void {
    const input = this.el.nativeElement as HTMLInputElement;
    const clean = cleanContainerNo(input.value);
    if (input.value === clean) return;
    const caret = Math.min(clean.length, Math.max(0, (input.selectionStart ?? clean.length) - (input.value.length - clean.length)));
    input.value = clean;
    try {
      input.setSelectionRange(caret, caret);
    } catch {
      /* not focusable in tests */
    }
    // Tell ngModel about the cleaned value.
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

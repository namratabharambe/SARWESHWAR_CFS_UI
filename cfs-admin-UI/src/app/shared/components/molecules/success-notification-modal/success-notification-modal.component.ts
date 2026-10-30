import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  HostListener,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';

@Component({
  selector: 'app-success-notification-modal',
  standalone: true,
  templateUrl: './success-notification-modal.component.html',
  styleUrls: ['./success-notification-modal.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SuccessNotificationModalComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);

  // Modal header/headline
  public readonly title = input<string>('Deleted Successfully');

  // Custom detailed message
  public readonly message = input<string>('');

  // Item identifiers
  public readonly itemName = input<string>('');
  public readonly itemType = input<string>('item');

  // Button text
  public readonly actionText = input<string>('Done');
  public readonly canUndo = input<boolean>(false);

  // Auto-dismiss duration in seconds (0 = disabled)
  public readonly autoDismissSec = input<number>(4);

  // Events
  public readonly closed = output<void>();
  public readonly undo = output<void>();

  // Progress for countdown bar (0% to 100%)
  public readonly progressPercent = signal<number>(100);
  public readonly isPaused = signal<boolean>(false);

  private timerInterval: any = null;

  public readonly displayMessage = computed<string>(() => {
    const custom = this.message();
    if (custom) return custom;

    const name = this.itemName();
    const type = this.itemType();
    if (name) {
      return `${type.charAt(0).toUpperCase() + type.slice(1)} "${name}" has been permanently removed.`;
    }
    return `The selected ${type} was deleted successfully.`;
  });

  public ngOnInit(): void {
    const sec = this.autoDismissSec();
    if (sec > 0) {
      const stepMs = 50;
      const totalSteps = (sec * 1000) / stepMs;
      let currentStep = totalSteps;

      this.timerInterval = setInterval(() => {
        if (this.isPaused()) return;
        currentStep--;
        const pct = Math.max(0, (currentStep / totalSteps) * 100);
        this.progressPercent.set(pct);

        if (currentStep <= 0) {
          clearInterval(this.timerInterval);
          this.closeModal();
        }
      }, stepMs);

      this.destroyRef.onDestroy(() => {
        if (this.timerInterval) clearInterval(this.timerInterval);
      });
    }
  }

  public pauseTimer(): void {
    this.isPaused.set(true);
  }

  public resumeTimer(): void {
    this.isPaused.set(false);
  }

  public closeModal(): void {
    if (this.timerInterval) clearInterval(this.timerInterval);
    this.closed.emit();
  }

  public onUndo(): void {
    if (this.timerInterval) clearInterval(this.timerInterval);
    this.undo.emit();
  }

  public onBackdropClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('success-modal-backdrop')) {
      this.closeModal();
    }
  }

  @HostListener('document:keydown.escape')
  public onEscape(): void {
    this.closeModal();
  }
}

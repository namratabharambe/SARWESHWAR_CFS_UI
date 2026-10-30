import {
  ChangeDetectionStrategy,
  Component,
  computed,
  HostListener,
  input,
  output,
} from '@angular/core';

@Component({
  selector: 'app-delete-confirmation-modal',
  standalone: true,
  templateUrl: './delete-confirmation-modal.component.html',
  styleUrls: ['./delete-confirmation-modal.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeleteConfirmationModalComponent {
  // Modal title in header (e.g. 'Delete Confirmation')
  public readonly headerTitle = input<string>('Delete Confirmation');

  // Main bold headline inside the body (e.g. 'Delete Location?')
  public readonly title = input<string>('Delete Location?');

  // Optional custom message. If omitted, formatted using itemName and itemType
  public readonly message = input<string>('');

  // Target item identifier / name (e.g. 'A-01-03-01')
  public readonly itemName = input<string>('');

  // Target item type (e.g. 'location', 'zone', 'category', 'gate')
  public readonly itemType = input<string>('location');

  // Button labels
  public readonly confirmText = input<string>('Delete');
  public readonly cancelText = input<string>('Cancel');

  // Loading state during async deletion
  public readonly isDeleting = input<boolean>(false);

  // Events
  public readonly confirmed = output<void>();
  public readonly cancelled = output<void>();

  // Computed display message
  public readonly displayMessage = computed<string>(() => {
    const custom = this.message();
    if (custom) return custom;

    const name = this.itemName();
    const type = this.itemType();
    if (name) {
      return `Are you sure you want to delete ${type} ${name}? This action cannot be undone.`;
    }
    return `Are you sure you want to delete this ${type}? This action cannot be undone.`;
  });

  public onBackdropClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('delete-modal-backdrop')) {
      if (!this.isDeleting()) {
        this.cancelled.emit();
      }
    }
  }

  public onCancel(): void {
    if (!this.isDeleting()) {
      this.cancelled.emit();
    }
  }

  public onConfirm(): void {
    if (!this.isDeleting()) {
      this.confirmed.emit();
    }
  }

  @HostListener('document:keydown.escape')
  public onEscapeKey(): void {
    if (!this.isDeleting()) {
      this.cancelled.emit();
    }
  }
}

import { ChangeDetectionStrategy, Component, inject, input, output, signal, viewChild } from '@angular/core';
import { TranslatePipe } from 'shared/pipes';
import { InventoryService } from 'shared/services/inventory.service';
import { AddInventoryFormData } from 'shared/types/inventory/inventory.interface';
import { saveError } from '../../bulk/container-template';
import { ContainerFormComponent, ContainerFormValue } from '../container-form/container-form.component';

/**
 * Inventory > Add Containers > Add one container: the container's basic data (shared form), saved with
 * POST /inventory/containers. The window closes once the API has added it; the table then reloads.
 */
@Component({
  selector: 'app-add-inventory-modal',
  standalone: true,
  imports: [ContainerFormComponent, TranslatePipe],
  templateUrl: './add-inventory-modal.component.html',
  styleUrls: ['./add-inventory-modal.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddInventoryModalComponent {
  public readonly isOpen = input<boolean>(false);
  public readonly close = output<void>();
  /** Emitted after the API has added the container. */
  public readonly save = output<AddInventoryFormData>();
  private readonly inventory = inject(InventoryService);
  private readonly form = viewChild(ContainerFormComponent);

  public readonly saving = signal(false);
  public readonly errorMessage = signal('');

  public onBackdropClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('modal-backdrop')) this.cancel();
  }

  public submitForm(): void {
    if (!this.saving()) this.form()?.submit();
  }

  public onSubmitted({ data }: ContainerFormValue): void {
    this.errorMessage.set('');
    this.saving.set(true);
    this.inventory.addInventory(data).subscribe({
      next: () => {
        this.saving.set(false);
        this.save.emit(data);
        this.form()?.reset();
        this.close.emit();
      },
      error: (err) => {
        this.saving.set(false);
        this.errorMessage.set(saveError(err));
      },
    });
  }

  public cancel(): void {
    if (this.saving()) return;
    this.errorMessage.set('');
    this.form()?.reset();
    this.close.emit();
  }
}

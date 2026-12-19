import { Component, inject } from '@angular/core';
import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import { firstValueFrom } from 'rxjs';
@Component({template:`<section class="dialog"><h2 id="confirm-title">{{message}}</h2>
<div class="actions"><button class="button secondary" (click)="ref.close(false)" cdkFocusInitial>Keep current</button>
<button class="button" (click)="ref.close(true)">Confirm</button></div></section>`})
export class ConfirmationDialogComponent {
  readonly message:string = inject(DIALOG_DATA);
  readonly ref = inject(DialogRef<boolean>);
}
export function confirmWith(dialog:Dialog, message:string) {
  return firstValueFrom(dialog.open<boolean>(ConfirmationDialogComponent,{data:message,ariaLabelledBy:'confirm-title',autoFocus:'first-tabbable'}).closed);
}

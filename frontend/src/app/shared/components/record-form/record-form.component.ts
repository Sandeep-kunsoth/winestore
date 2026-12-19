import { Component, effect, input, output, signal } from '@angular/core';
import { FormControl, FormRecord, ReactiveFormsModule, ValidatorFn, Validators } from '@angular/forms';

export type Value = string | number | boolean | null;
export type FormValues = Record<string,Value>;
export interface Option { value:string; label:string; }
export interface Field {
  key:string; label:string; type?:'text'|'tel'|'password'|'email'|'textarea'|'number'|'checkbox'|'select'|'date'|'datetime-local'|'url';
  options?:readonly Option[]; required?:boolean; min?:number; max?:number; step?:number; maxLength?:number;
  hint?:string; autocomplete?:string; initial?:Value; span?:boolean; validators?:ValidatorFn[];
}
const integer:ValidatorFn = control => control.value == null || control.value === '' || Number.isSafeInteger(control.value) ? null : {integer:true};
@Component({
  selector:'ws-record-form', imports:[ReactiveFormsModule], templateUrl:'./record-form.component.html',
})
export class RecordFormComponent {
  fields=input.required<readonly Field[]>();
  values=input<FormValues>({});
  groupValidators=input<ValidatorFn[]>([]);
  submitLabel=input('Save changes');
  busy=input(false);
  submitted=output<FormValues>();
  controlsChanged=output<FormRecord<FormControl<Value>>>();
  readonly shown=signal<Record<string,boolean>>({});
  readonly form=new FormRecord<FormControl<Value>>({});
  toggle(key:string) { this.shown.update(values=>({...values,[key]:!values[key]})); }
  constructor() {
    effect(() => {
      const fields = this.fields();
      const values = this.values();
      const groupValidators = this.groupValidators();
      for (const key of Object.keys(this.form.controls)) {
        if (!fields.some(field => field.key === key)) this.form.removeControl(key);
      }
      for (const field of fields) {
        const validators = [...(field.validators ?? [])];
        if (field.required) validators.push(field.type === 'checkbox' ? Validators.requiredTrue : Validators.required);
        if (field.type === 'email') validators.push(Validators.email);
        if (field.type === 'number' && (!field.step || field.step === 1)) validators.push(integer);
        if (field.min != null) validators.push(Validators.min(field.min));
        if (field.max != null) validators.push(Validators.max(field.max));
        if (field.maxLength != null) validators.push(Validators.maxLength(field.maxLength));
        const current=this.form.controls[field.key];
        if (current) {
          current.setValidators(validators);
          current.updateValueAndValidity({emitEvent:false});
          continue;
        }
        const value=values[field.key] ?? field.initial ?? (field.type === 'checkbox' ? false : '');
        this.form.addControl(field.key,new FormControl<Value>(value,validators));
      }
      this.form.setValidators(groupValidators);
      this.form.updateValueAndValidity({emitEvent:false});
      this.controlsChanged.emit(this.form);
    });
    effect(() => {
      const values=this.values(); 
      for (const [key,value] of Object.entries(values)) this.form.controls[key]?.reset(value,{emitEvent:false});
    });
  }
  error(key:string) {
    const control=this.form.controls[key];
    if (!control?.touched) return '';
    if (key==='confirmPassword' && this.form.hasError('passwordMismatch')) return 'Passwords must match.';
    if (control.hasError('required')) return 'This field is required.';
    if (control.hasError('email')) return 'Enter a valid email address.';
    if (control.hasError('strongPassword')) return 'Use 8 or more characters with uppercase, lowercase, a digit and a symbol, up to 72 UTF-8 bytes.';
    if (control.hasError('birthDate')) return 'Enter a valid birth date.';
    if (control.hasError('passwordBytes')) return 'Use no more than 72 UTF-8 bytes.';
    if (control.hasError('pattern')) return 'Check the required format.';
    if (control.hasError('integer')) return 'Enter a whole number.';
    if (control.hasError('min') || control.hasError('max')) return 'Enter a value within the allowed range.';
    if (control.hasError('maxlength') || control.hasError('minlength')) return 'Check the allowed length.';
    return '';
  }
  submit() {
    this.form.markAllAsTouched();
    if (this.form.valid && !this.busy()) this.submitted.emit(this.form.getRawValue());
  }
}

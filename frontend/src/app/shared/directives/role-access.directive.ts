import { Directive,TemplateRef,ViewContainerRef,effect,inject,input } from '@angular/core';
import { AuthService } from '../../core/services/auth.service';
import { Role } from '../../models/user.model';
@Directive({selector:'[wsRoleAccess]'})
export class RoleAccessDirective {
  readonly wsRoleAccess=input.required<Role>();
  private readonly auth=inject(AuthService);
  private readonly view=inject(ViewContainerRef);
  private readonly template=inject(TemplateRef);
  constructor() { effect(() => { this.view.clear(); if (this.auth.user()?.role === this.wsRoleAccess()) this.view.createEmbeddedView(this.template); }); }
}

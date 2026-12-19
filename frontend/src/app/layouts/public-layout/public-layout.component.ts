import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterOutlet } from '@angular/router';
import { map } from 'rxjs';
import { AiService } from '../../core/services/ai.service';
import { SupportChatComponent } from '../../shared/components/support-chat/support-chat.component';
import { NavbarComponent } from '../../shared/components/navbar/navbar.component';
import { FooterComponent } from '../../shared/components/footer/footer.component';
@Component({
  imports: [RouterOutlet, NavbarComponent, FooterComponent, SupportChatComponent],
  template: `
    <ws-navbar />
    <main id="main"><router-outlet /></main>
    <ws-footer />
    @defer (when aiEnabled()) { <ws-support-chat /> }
  `,
})
export class PublicLayoutComponent {
  readonly aiEnabled = toSignal(inject(AiService).status.pipe(map(status => status.enabled)), {initialValue: false});
}

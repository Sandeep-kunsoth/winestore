import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { AiService, ChatReply } from '../../../core/services/ai.service';

type Message = { text: string; sender: 'You' | 'Winestore help'; source?: ChatReply['source'] };

@Component({
  selector: 'ws-support-chat',
  imports: [FormsModule, RouterLink],
  templateUrl: './support-chat.component.html',
  styleUrl: './support-chat.component.scss',
})
export class SupportChatComponent {
  private readonly ai = inject(AiService);
  private readonly router = inject(Router);
  private pending?: Subscription;
  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');
  readonly open = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly history = signal<Message[]>([]);
  readonly suggestions = ['How do I reset my password?', 'How do I check my simulated order status?', 'How can I create a support ticket?'];
  draft = '';

  send(value: string) {
    const message = value.trim();
    if (!message || message.length > 500 || this.busy()) return;
    this.draft = '';
    this.error.set('');
    this.busy.set(true);
    this.history.update(items => [...items.slice(-39), {text: message, sender: 'You'}]);
    const orderId = /\b(?:order|payment|tracking)\b/i.test(message)
      ? /^\/orders\/([a-f0-9]{24})(?:[/?#]|$)/i.exec(this.router.url)?.[1] : undefined;
    this.pending = this.ai.chat(message, orderId).subscribe({
      next: reply => {
        this.history.update(items => [...items, {text: reply.answer, sender: 'Winestore help', source: reply.source}]);
        this.busy.set(false);
      },
      error: () => {
        this.busy.set(false);
        this.error.set('Website help is temporarily unavailable.');
      },
    });
  }

  close() {
    this.open.set(false);
    this.trigger()?.nativeElement.focus();
  }

  clear() {
    this.pending?.unsubscribe();
    this.busy.set(false);
    this.history.set([]);
    this.error.set('');
    this.draft = '';
  }

  ngOnDestroy() { this.pending?.unsubscribe(); }
}

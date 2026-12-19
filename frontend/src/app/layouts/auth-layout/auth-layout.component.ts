import { Component } from '@angular/core';
import { RouterLink,RouterOutlet } from '@angular/router';
@Component({imports:[RouterLink,RouterOutlet],template:`
<div class="auth-shell">
  <a class="auth-logo" routerLink="/">winestore<span>.</span><small>Back to catalog</small></a>
  <div class="auth-columns">
    <aside class="auth-photo"><img src="/images/catalog-editorial.webp" alt=""><p>Academic demonstration · Fictional catalog</p></aside>
    <main id="main" class="auth-content"><router-outlet /></main>
  </div>
</div>`,styles:`
.auth-shell { min-height:100dvh;background:var(--cream);padding:clamp(1rem,4vw,3rem) }
.auth-logo { display:inline-flex;align-items:baseline;gap:.15rem;text-decoration:none;font:2rem var(--serif);margin-bottom:1.2rem }
.auth-logo span { color:#876221 }.auth-logo small { font: .8rem var(--sans);margin-left:1rem }
.auth-columns { display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);max-width:1210px;margin:auto;border-radius:8px;overflow:hidden;background:white;border:1px solid var(--line) }
.auth-content { min-width:0;padding:clamp(1.4rem,5vw,4.5rem);align-content:center }
.auth-content h1 { font-size:clamp(2.1rem,4vw,3.25rem) }
.auth-photo {position:relative;min-height:640px;background:var(--wine-dark)}.auth-photo img {height:100%;position:absolute;inset:0}.auth-photo p {position:absolute;bottom:1rem;left:1rem;background:var(--wine-dark);color:white;padding:.45rem .65rem;margin:0;font-size:.78rem}
@media(max-width:820px) { .auth-columns {grid-template-columns:1fr;max-width:630px}.auth-photo{display:none} }
`})
export class AuthLayoutComponent {}

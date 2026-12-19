import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
@Component({selector:'ws-footer',imports:[RouterLink],template:`
<footer class="site-footer"><div class="wrap">
  <div class="footer-top"><div><a class="footer-logo" routerLink="/">winestore<span>.</span></a><p>Academic demonstration with simulated transactions.</p></div>
  <div><strong>Explore</strong><a routerLink="/catalog">Catalog</a><a routerLink="/about">About Winestore</a><a routerLink="/responsible-consumption">Responsible consumption</a></div>
  <div><strong>Help</strong><a routerLink="/contact">Contact</a><a routerLink="/faq">FAQ</a><a routerLink="/cancellation">Cancellation policy</a></div>
  <div><strong>Policies</strong><a routerLink="/privacy">Privacy policy</a><a routerLink="/terms">Terms and conditions</a></div></div>
  <div class="footer-bottom">© Winestore Academic Project <span>Simulated payments and order activity only</span></div>
</div></footer>`,styles:`
.site-footer{background:#261821;color:#fbf3ed;padding:3rem 0 1rem;margin-top:2.25rem}.footer-top{display:grid;grid-template-columns:2fr repeat(3,1fr);gap:1.5rem}
.footer-top strong,.footer-top a{display:block}.footer-top a{color:#f1dcd4;margin:.28rem 0;text-decoration:none}.footer-top a:hover{text-decoration:underline}
.footer-top p{color:#dcc7be;max-width:30ch}.footer-top .footer-logo{font:2.25rem var(--serif);letter-spacing:-.05em}.footer-logo span{color:var(--gold)}
.footer-bottom{border-top:1px solid #61454e;margin-top:2rem;padding-top:1rem;display:flex;gap:.7rem;justify-content:space-between;color:#dcc7be;font-size:.8rem}
@media(max-width:690px){.footer-top{grid-template-columns:1fr 1fr}.footer-top>div:first-child{grid-column:1/-1}.footer-bottom{flex-wrap:wrap}}
`})
export class FooterComponent {}

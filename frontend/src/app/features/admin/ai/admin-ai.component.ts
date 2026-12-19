import { Component, DestroyRef, OnInit, computed, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { tap } from 'rxjs';
import { AiService, AiStatus, Forecast, ReviewSentiment, Sentiment, SentimentSummary } from '../../../core/services/ai.service';
import { ProductService } from '../../../core/services/product.service';
import { Page } from '../../../models/api-response.model';
import { Product } from '../../../models/product.model';
import { ChartCardComponent } from '../../../shared/components/chart-card/chart-card.component';
import { PaginationComponent } from '../../../shared/components/pagination/pagination.component';
import { Resource } from '../../../shared/workflow';

type View = 'full' | 'forecast' | 'sentiment' | 'reviews';

@Component({
  selector: 'ws-admin-ai',
  imports: [FormsModule, RouterLink, ChartCardComponent, PaginationComponent],
  templateUrl: './admin-ai.component.html',
})
export class AdminAiComponent implements OnInit {
  readonly view = input<View, View | undefined>('full', {transform: selected => selected ?? 'full'});
  private readonly ai = inject(AiService);
  private readonly products = inject(ProductService);
  private readonly destroy = inject(DestroyRef);
  readonly status = new Resource<AiStatus>();
  readonly forecast = new Resource<Forecast>();
  readonly sentiment = new Resource<SentimentSummary>();
  readonly reviewPage = new Resource<Page<ReviewSentiment>>();
  readonly matchingProducts = new Resource<Page<Product>>();
  readonly horizons = ['7', '14', '30'];
  readonly sentiments: Sentiment[] = ['positive', 'neutral', 'negative'];
  readonly modelNames = ['search', 'chat', 'forecast', 'sentiment'] as const;
  readonly forecastSeries = computed(() => [{label: 'Estimated units', values: this.horizons.map(days => this.forecast.data()?.horizons[days] ?? 0)}]);
  readonly sentimentSeries = computed(() => [{label: 'Published reviews', values: this.sentiments.map(label => this.sentiment.data()?.counts[label] ?? 0)}]);
  readonly forecastRequested = computed(() => ['full', 'forecast'].includes(this.view()));
  readonly sentimentRequested = computed(() => ['full', 'sentiment'].includes(this.view()));
  readonly reviewsRequested = computed(() => ['full', 'reviews'].includes(this.view()));
  productQuery = '';

  ngOnInit() {
    if (this.view() === 'full') {
      this.refresh();
      return;
    }
    this.ai.status.pipe(takeUntilDestroyed(this.destroy)).subscribe(status => {
      if (status.enabled) this.refresh();
    });
  }

  refresh() {
    this.status.load(this.ai.adminStatus().pipe(tap(status => {
      if (!status.enabled) return;
      if (this.view() === 'full' && !this.matchingProducts.data()) this.findProducts();
      if (this.forecastRequested()) this.loadForecast();
      if (this.sentimentRequested()) this.sentiment.load(this.ai.sentiment(), true);
      if (this.reviewsRequested()) this.loadReviews(1);
    })), true);
  }

  findProducts() { this.matchingProducts.load(this.products.adminList({q: this.productQuery.trim(), limit: 12}), true); }
  loadForecast(productId?: string) { this.forecast.load(this.ai.forecast(productId), true); }
  loadReviews(page: number) { this.reviewPage.load(this.ai.reviews(page), true); }
}

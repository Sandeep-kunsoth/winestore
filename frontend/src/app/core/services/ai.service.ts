import { Injectable, inject } from '@angular/core';
import { catchError, map, of, shareReplay } from 'rxjs';
import { ApiService } from './api.service';
import { Page, Query } from '../../models/api-response.model';
import { Product } from '../../models/product.model';

export type AiModel = 'search' | 'chat' | 'forecast' | 'sentiment';
export type Sentiment = 'positive' | 'neutral' | 'negative';
export interface AiStatus { enabled: boolean; available: boolean; models?: Record<AiModel, boolean>; }
export interface ChatReply { answer: string; matched: boolean; source?: { title: string; path: string }; }
export interface SearchResult extends Page<Product> { mode?: 'semantic' | 'keyword'; }
export interface ModelInfo {
  version: string; algorithm: string; datasetVersion: string; trainedAt: string; limitations: string[];
  dataset: { rows: number; synthetic: boolean };
  test: { mae?: number; rmse?: number; r2?: number; accuracy?: number; precisionMacro?: number; recallMacro?: number; f1Macro?: number };
}
export interface Forecast {
  predictionDate: string; productsRepresented: number; productName?: string;
  horizons: Record<string, number>; daily: { date: string; units: number; lowerUnits?: number; upperUnits?: number }[];
  uncertainty: { scope: string; units: number[] }; model: ModelInfo;
}
export interface SentimentSummary { counts: Record<Sentiment, number>; analyzed: number; scopeLimit: number; model: ModelInfo; }
export interface ReviewSentiment { _id: string; title: string; sentiment: Sentiment | null; }

@Injectable({providedIn: 'root'})
export class AiService {
  private readonly api = inject(ApiService);
  readonly status = this.api.get<AiStatus>('/ai/status').pipe(
    catchError(() => of({enabled: false, available: false})), shareReplay({bufferSize: 1, refCount: false}),
  );
  search(query: Query) { return this.api.get<SearchResult>('/products/semantic-search', query); }
  chat(message: string, orderId?: string) {
    return this.api.request<ChatReply>('POST', '/ai/chat', {message, ...(orderId ? {orderId} : {})}, Boolean(orderId))
      .pipe(map(result => result.data));
  }
  adminStatus() { return this.api.get<AiStatus>('/admin/ai/status', {}, true); }
  forecast(productId?: string) {
    return this.api.get<Forecast>('/admin/ai/forecast/' + (productId ? encodeURIComponent(productId) : 'summary'), {}, true);
  }
  sentiment() { return this.api.get<SentimentSummary>('/admin/ai/sentiment/summary', {}, true); }
  reviews(page = 1) { return this.api.get<Page<ReviewSentiment>>('/admin/ai/sentiment/reviews', {page, limit: 12}, true); }
}

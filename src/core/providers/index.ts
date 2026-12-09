import { ProviderConfig } from '../types.js';
import { AIProvider } from './base.js';
import { ComfyUIProvider } from './comfyui.js';
import { GeminiAIProvider } from './gemini.js';
import { MockAIProvider } from './mock.js';
import { OpenAIProvider } from './openai.js';

export function createAIProvider(config: ProviderConfig): AIProvider {
  switch (config.provider) {
    case 'gemini':
      return new GeminiAIProvider(config);
    case 'openai':
      return new OpenAIProvider(config);
    case 'comfyui':
      return new ComfyUIProvider(config);
    case 'mock':
    default:
      return new MockAIProvider(config);
  }
}

export type { AIProvider } from './base.js';

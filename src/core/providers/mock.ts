import sharp from 'sharp';
import {
  AIProviderName,
  AssetCategory,
  ArtStyle,
  PartSpec,
  ProviderConfig,
  RigPlan,
} from '../types.js';
import { buildDefaultRigPlan } from '../spine/presets.js';
import { BaseAIProvider } from './base.js';

/**
 * Offline Procedural 2D Game Art Provider (Mock Mode).
 * Generates clean, shaded, multi-part 2D game sprites via SVG -> PNG
 * so users can test, preview, and export real Spine 4.2 assets with zero API keys.
 */
export class MockAIProvider extends BaseAIProvider {
  readonly name: AIProviderName = 'mock';

  constructor(config: ProviderConfig) {
    super(config);
  }

  async planRig(
    prompt: string,
    category: AssetCategory,
    style: ArtStyle,
    name?: string,
    animations?: string[]
  ): Promise<RigPlan> {
    return buildDefaultRigPlan(prompt, category, style, name, animations);
  }

  async generatePartImage(part: PartSpec, plan: RigPlan): Promise<Buffer> {
    const svg = this.renderPartSvg(part, plan);
    return sharp(Buffer.from(svg)).png().toBuffer();
  }

  async generateFullImage(plan: RigPlan): Promise<Buffer> {
    const w = 512;
    const h = 512;
    const { primary, secondary, accent, skin, outline } = plan.palette;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
      <defs>
        <linearGradient id="gMain" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${primary}" />
          <stop offset="100%" stop-color="${secondary}" />
        </linearGradient>
      </defs>
      <!-- Legs -->
      <rect x="200" y="340" width="44" height="120" rx="18" fill="${secondary}" stroke="${outline}" stroke-width="6"/>
      <rect x="268" y="340" width="44" height="120" rx="18" fill="${secondary}" stroke="${outline}" stroke-width="6"/>
      <!-- Arms -->
      <rect x="132" y="215" width="44" height="118" rx="20" fill="${primary}" stroke="${outline}" stroke-width="6"/>
      <rect x="336" y="215" width="44" height="118" rx="20" fill="${primary}" stroke="${outline}" stroke-width="6"/>
      <!-- Torso -->
      <rect x="184" y="200" width="144" height="154" rx="32" fill="url(#gMain)" stroke="${outline}" stroke-width="6"/>
      <polygon points="256,225 282,272 256,310 230,272" fill="${accent}" stroke="${outline}" stroke-width="4"/>
      <!-- Head -->
      <circle cx="256" cy="128" r="70" fill="${skin}" stroke="${outline}" stroke-width="6"/>
      <path d="M 186 118 Q 256 32 326 118 Z" fill="${primary}" stroke="${outline}" stroke-width="6"/>
      <circle cx="232" cy="134" r="9" fill="${outline}"/>
      <circle cx="280" cy="134" r="9" fill="${outline}"/>
      <circle cx="235" cy="130" r="3" fill="#ffffff"/>
      <circle cx="283" cy="130" r="3" fill="#ffffff"/>
      <path d="M 244 158 Q 256 168 268 158" fill="none" stroke="${outline}" stroke-width="4" stroke-linecap="round"/>
    </svg>`;
    return sharp(Buffer.from(svg)).png().toBuffer();
  }

  private renderPartSvg(part: PartSpec, plan: RigPlan): string {
    const w = part.width;
    const h = part.height;
    const { primary, secondary, accent, skin, outline } = plan.palette;
    const sw = Math.max(3, Math.round(Math.min(w, h) * 0.045));

    let body = '';
    switch (part.role) {
      case 'head': {
        const cx = w / 2;
        const cy = h * 0.54;
        const r = Math.min(w, h) * 0.38;
        const isCreature = plan.category === 'creature';
        body = `
          <defs>
            <radialGradient id="hGrad" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stop-color="${isCreature ? secondary : '#fff3e8'}" />
              <stop offset="100%" stop-color="${isCreature ? primary : skin}" />
            </radialGradient>
          </defs>
          ${
            isCreature
              ? `<polygon points="${cx - r * 0.7},${cy - r * 0.5} ${cx - r * 0.95},${cy - r * 1.25} ${cx - r * 0.25},${cy - r * 0.85}" fill="${accent}" stroke="${outline}" stroke-width="${sw}" stroke-linejoin="round"/>
                 <polygon points="${cx + r * 0.7},${cy - r * 0.5} ${cx + r * 0.95},${cy - r * 1.25} ${cx + r * 0.25},${cy - r * 0.85}" fill="${accent}" stroke="${outline}" stroke-width="${sw}" stroke-linejoin="round"/>`
              : ''
          }
          <ellipse cx="${cx}" cy="${cy}" rx="${r}" ry="${r * 0.95}" fill="url(#hGrad)" stroke="${outline}" stroke-width="${sw}" />
          ${
            !isCreature
              ? `<path d="M ${cx - r * 1.02} ${cy - r * 0.12} Q ${cx} ${cy - r * 1.45} ${cx + r * 1.02} ${cy - r * 0.12} Q ${cx + r * 0.45} ${cy - r * 0.55} ${cx} ${cy - r * 0.35} Q ${cx - r * 0.45} ${cy - r * 0.55} ${cx - r * 1.02} ${cy - r * 0.12} Z" fill="${primary}" stroke="${outline}" stroke-width="${sw}" stroke-linejoin="round"/>
                 <polygon points="${cx},${cy - r * 0.95} ${cx + r * 0.2},${cy - r * 0.6} ${cx},${cy - r * 0.45} ${cx - r * 0.2},${cy - r * 0.6}" fill="${accent}" stroke="${outline}" stroke-width="${Math.max(2, sw - 2)}"/>`
              : ''
          }
          <!-- Eyes -->
          <ellipse cx="${cx - r * 0.34}" cy="${cy + r * 0.06}" rx="${r * 0.14}" ry="${r * 0.18}" fill="${outline}" />
          <ellipse cx="${cx + r * 0.34}" cy="${cy + r * 0.06}" rx="${r * 0.14}" ry="${r * 0.18}" fill="${outline}" />
          <circle cx="${cx - r * 0.30}" cy="${cy}" r="${r * 0.055}" fill="#ffffff" />
          <circle cx="${cx + r * 0.38}" cy="${cy}" r="${r * 0.055}" fill="#ffffff" />
          <!-- Cheeks -->
          <ellipse cx="${cx - r * 0.52}" cy="${cy + r * 0.26}" rx="${r * 0.12}" ry="${r * 0.07}" fill="#ff758f" opacity="0.45" />
          <ellipse cx="${cx + r * 0.52}" cy="${cy + r * 0.26}" rx="${r * 0.12}" ry="${r * 0.07}" fill="#ff758f" opacity="0.45" />
          <!-- Smile -->
          <path d="M ${cx - r * 0.18} ${cy + r * 0.38} Q ${cx} ${cy + r * 0.52} ${cx + r * 0.18} ${cy + r * 0.38}" fill="none" stroke="${outline}" stroke-width="${Math.max(2, sw - 1)}" stroke-linecap="round"/>
        `;
        break;
      }
      case 'torso': {
        body = `
          <defs>
            <linearGradient id="tGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${primary}" />
              <stop offset="100%" stop-color="${secondary}" />
            </linearGradient>
          </defs>
          <rect x="${w * 0.14}" y="${h * 0.08}" width="${w * 0.72}" height="${h * 0.84}" rx="${w * 0.22}" fill="url(#tGrad)" stroke="${outline}" stroke-width="${sw}"/>
          <!-- Belt -->
          <rect x="${w * 0.14}" y="${h * 0.66}" width="${w * 0.72}" height="${h * 0.14}" fill="${outline}" opacity="0.75"/>
          <rect x="${w * 0.41}" y="${h * 0.64}" width="${w * 0.18}" height="${h * 0.18}" rx="4" fill="${accent}" stroke="${outline}" stroke-width="${Math.max(2, sw - 2)}"/>
          <!-- Chest Emblem -->
          <polygon points="${w * 0.5},${h * 0.22} ${w * 0.68},${h * 0.4} ${w * 0.5},${h * 0.56} ${w * 0.32},${h * 0.4}" fill="${accent}" stroke="${outline}" stroke-width="${Math.max(2, sw - 2)}"/>
          <!-- Highlight -->
          <path d="M ${w * 0.25} ${h * 0.18} L ${w * 0.25} ${h * 0.55}" stroke="#ffffff" stroke-width="4" stroke-linecap="round" opacity="0.3"/>
        `;
        break;
      }
      case 'arm_l':
      case 'arm_r': {
        body = `
          <defs>
            <linearGradient id="aGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${primary}" />
              <stop offset="100%" stop-color="${secondary}" />
            </linearGradient>
          </defs>
          <rect x="${w * 0.22}" y="${h * 0.08}" width="${w * 0.56}" height="${h * 0.68}" rx="${w * 0.26}" fill="url(#aGrad)" stroke="${outline}" stroke-width="${sw}"/>
          <circle cx="${w * 0.5}" cy="${h * 0.2}" r="${w * 0.24}" fill="${accent}" stroke="${outline}" stroke-width="${Math.max(2, sw - 1)}"/>
          <circle cx="${w * 0.5}" cy="${h * 0.82}" r="${w * 0.25}" fill="${skin}" stroke="${outline}" stroke-width="${sw}"/>
        `;
        break;
      }
      case 'leg_l':
      case 'leg_r': {
        body = `
          <rect x="${w * 0.22}" y="${h * 0.06}" width="${w * 0.56}" height="${h * 0.62}" rx="${w * 0.22}" fill="${secondary}" stroke="${outline}" stroke-width="${sw}"/>
          <path d="M ${w * 0.18} ${h * 0.62} L ${w * 0.82} ${h * 0.62} L ${w * 0.88} ${h * 0.90} Q ${w * 0.5} ${h * 0.96} ${w * 0.14} ${h * 0.90} Z" fill="${primary}" stroke="${outline}" stroke-width="${sw}" stroke-linejoin="round"/>
          <rect x="${w * 0.22}" y="${h * 0.58}" width="${w * 0.56}" height="${h * 0.1}" rx="4" fill="${accent}" stroke="${outline}" stroke-width="${Math.max(2, sw - 2)}"/>
        `;
        break;
      }
      case 'weapon': {
        body = `
          <defs>
            <linearGradient id="wGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#f8fafc" />
              <stop offset="50%" stop-color="${secondary}" />
              <stop offset="100%" stop-color="#94a3b8" />
            </linearGradient>
          </defs>
          <!-- Blade -->
          <polygon points="${w * 0.5},${h * 0.04} ${w * 0.72},${h * 0.22} ${w * 0.64},${h * 0.72} ${w * 0.36},${h * 0.72} ${w * 0.28},${h * 0.22}" fill="url(#wGrad)" stroke="${outline}" stroke-width="${sw}" stroke-linejoin="round"/>
          <line x1="${w * 0.5}" y1="${h * 0.12}" x2="${w * 0.5}" y2="${h * 0.68}" stroke="#ffffff" stroke-width="3" opacity="0.7"/>
          <!-- Guard -->
          <rect x="${w * 0.14}" y="${h * 0.68}" width="${w * 0.72}" height="${h * 0.09}" rx="6" fill="${accent}" stroke="${outline}" stroke-width="${sw}"/>
          <!-- Grip -->
          <rect x="${w * 0.4}" y="${h * 0.77}" width="${w * 0.2}" height="${h * 0.17}" rx="4" fill="${primary}" stroke="${outline}" stroke-width="${sw}"/>
          <circle cx="${w * 0.5}" cy="${h * 0.94}" r="${w * 0.12}" fill="${accent}" stroke="${outline}" stroke-width="${Math.max(2, sw - 1)}"/>
        `;
        break;
      }
      case 'wing_l':
      case 'wing_r': {
        const flip = part.role === 'wing_r';
        const tx = flip ? `translate(${w}, 0) scale(-1, 1)` : '';
        body = `
          <g transform="${tx}">
            <path d="M ${w * 0.88} ${h * 0.65} Q ${w * 0.45} ${h * 0.05} ${w * 0.08} ${h * 0.22} Q ${w * 0.24} ${h * 0.52} ${w * 0.16} ${h * 0.82} Q ${w * 0.55} ${h * 0.74} ${w * 0.88} ${h * 0.65} Z" fill="${secondary}" stroke="${outline}" stroke-width="${sw}" stroke-linejoin="round"/>
            <path d="M ${w * 0.82} ${h * 0.62} Q ${w * 0.48} ${h * 0.24} ${w * 0.22} ${h * 0.34}" fill="none" stroke="${accent}" stroke-width="4" stroke-linecap="round"/>
          </g>
        `;
        break;
      }
      case 'tail': {
        body = `
          <path d="M ${w * 0.12} ${h * 0.55} Q ${w * 0.55} ${h * 0.85} ${w * 0.9} ${h * 0.3} Q ${w * 0.62} ${h * 0.15} ${w * 0.12} ${h * 0.55} Z" fill="${primary}" stroke="${outline}" stroke-width="${sw}" stroke-linejoin="round"/>
          <circle cx="${w * 0.86}" cy="${h * 0.32}" r="${h * 0.12}" fill="${accent}" stroke="${outline}" stroke-width="${Math.max(2, sw - 1)}"/>
        `;
        break;
      }
      case 'base': {
        body = `
          <ellipse cx="${w * 0.5}" cy="${h * 0.62}" rx="${w * 0.44}" ry="${h * 0.3}" fill="${secondary}" stroke="${outline}" stroke-width="${sw}"/>
          <ellipse cx="${w * 0.5}" cy="${h * 0.48}" rx="${w * 0.36}" ry="${h * 0.22}" fill="${primary}" stroke="${outline}" stroke-width="${sw}"/>
          <ellipse cx="${w * 0.5}" cy="${h * 0.46}" rx="${w * 0.24}" ry="${h * 0.12}" fill="${accent}" opacity="0.65"/>
        `;
        break;
      }
      case 'accessory': {
        body = `
          <defs>
            <radialGradient id="cGrad" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stop-color="#ffffff" />
              <stop offset="45%" stop-color="${accent}" />
              <stop offset="100%" stop-color="${primary}" />
            </radialGradient>
          </defs>
          <polygon points="${w * 0.5},${h * 0.08} ${w * 0.84},${h * 0.48} ${w * 0.5},${h * 0.92} ${w * 0.16},${h * 0.48}" fill="url(#cGrad)" stroke="${outline}" stroke-width="${sw}" stroke-linejoin="round"/>
          <polygon points="${w * 0.5},${h * 0.18} ${w * 0.68},${h * 0.48} ${w * 0.5},${h * 0.78} ${w * 0.32},${h * 0.48}" fill="#ffffff" opacity="0.32"/>
        `;
        break;
      }
      case 'body':
      default: {
        body = `
          <defs>
            <radialGradient id="bGrad" cx="35%" cy="30%" r="75%">
              <stop offset="0%" stop-color="${secondary}" />
              <stop offset="100%" stop-color="${primary}" />
            </radialGradient>
          </defs>
          <rect x="${w * 0.1}" y="${h * 0.12}" width="${w * 0.8}" height="${h * 0.76}" rx="${Math.min(w, h) * 0.28}" fill="url(#bGrad)" stroke="${outline}" stroke-width="${sw}"/>
          <ellipse cx="${w * 0.5}" cy="${h * 0.55}" rx="${w * 0.24}" ry="${h * 0.22}" fill="${accent}" opacity="0.85" stroke="${outline}" stroke-width="${Math.max(2, sw - 2)}"/>
          <ellipse cx="${w * 0.34}" cy="${h * 0.32}" rx="${w * 0.12}" ry="${h * 0.07}" fill="#ffffff" opacity="0.4"/>
        `;
        break;
      }
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
  }
}

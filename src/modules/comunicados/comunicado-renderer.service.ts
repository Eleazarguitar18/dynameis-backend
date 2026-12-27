import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import {
  Canvas,
  createCanvas,
  GlobalFonts,
  Image,
  loadImage,
  SKRSContext2D,
} from '@napi-rs/canvas';
import { generarMensajeComunicado, slugComunicado } from './comunicado-message.util';

export interface RenderParticipante {
  nombre: string;
  rol?: string | null;
  seleccionado?: boolean;
}

export interface RenderComunicadoInput {
  titulo: string;
  motivo?: string | null;
  fecha_texto?: string | null;
  lugar?: string | null;
  participantes: RenderParticipante[];
  bg_mode?: string | null;
  bg_custom?: string | null;
  scrim?: number | null;
  mostrar_iconos?: boolean | null;
}

export interface RenderComunicadoResult {
  buffer: Buffer;
  width: number;
  height: number;
  filename: string;
  mime: string;
  mensaje: string;
}

const W = 1080;
const BASE_H = 1440;
const BOTTOM_RESERVED = 86;
const MARGIN = 84;
const CONTENT_W = W - MARGIN * 2;
const GOLD = '#e9c67c';
const CREAM = '#f8efdf';
const FONT_DISPLAY = 'Cinzel, Georgia, "Times New Roman", serif';
const FONT_BODY =
  'Inter, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

const BODY_Y0 = 580;
const BODY_STOPS: Array<{ t: number; c: [number, number, number] }> = [
  { t: 0, c: [33, 11, 14] },
  { t: 0.45, c: [25, 7, 9] },
  { t: 1, c: [16, 4, 5] },
];
const PART_GAP = 26;
const PART_HEAD_H = 36;
const PART_HEAD_SUB = 14;

interface FitPlainOpts {
  family: string;
  weight: string;
  maxSize: number;
  minSize: number;
  maxWidth: number;
  maxLines: number;
  lh?: number;
}

interface FitPlainResult {
  font: string;
  size: number;
  lines: string[];
  lineHeight: number;
  height: number;
}

interface TokenColor {
  w: string;
  wNoDot?: string | null;
  font: string;
  color: string;
}

interface WrappedLine {
  tokens: TokenColor[];
  width: number;
}

interface ParticipantCell {
  entry: RenderParticipante;
  lines: WrappedLine[];
  height: number;
  maxLineW: number;
}

interface ParticipantRow {
  cells: ParticipantCell[];
  height: number;
}

interface ParticipantLayout {
  cols: number;
  scale: number;
  cellW: number;
  colGap: number;
  rowGap: number;
  nameSize: number;
  roleSize: number;
  lineHeight: number;
  bulletW: number;
  rows: ParticipantRow[];
  height: number;
  usedW: number;
}

interface ContentMetrics {
  topStart: number;
  titleFit: FitPlainResult;
  motiveFit: FitPlainResult | null;
  detailFits: FitPlainResult[];
  blocks: Array<{ type: string; h: number; gap: number }>;
  fixedH: number;
  selected: RenderParticipante[];
}

/** Dibuja un comunicado en un canvas y devuelve el PNG (puerto del HTML original). */
class PosterCanvas {
  readonly canvas: Canvas;
  readonly ctx: SKRSContext2D;
  height: number = BASE_H;

  constructor(
    private readonly input: RenderComunicadoInput,
    private readonly defaultBg: Image | null,
    private readonly customBg: Image | null,
  ) {
    this.canvas = createCanvas(W, this.height);
    this.ctx = this.canvas.getContext('2d');
  }

  private get bgMode(): 'poster' | 'clean' | 'custom' {
    if (this.input.bg_mode === 'custom' && this.customBg) return 'custom';
    if (this.input.bg_mode === 'clean') return 'clean';
    return 'poster';
  }

  private get scrim(): number {
    const v = this.input.scrim;
    if (typeof v !== 'number' || Number.isNaN(v)) return 0.62;
    return Math.min(1, Math.max(0, v));
  }

  private get mostrarIconos(): boolean {
    return this.input.mostrar_iconos !== false;
  }

  private bodyRgbAt(y: number): [number, number, number] {
    const t = Math.min(1, Math.max(0, (y - BODY_Y0) / (this.height - BODY_Y0)));
    let a = BODY_STOPS[0];
    let b = BODY_STOPS[BODY_STOPS.length - 1];
    for (let i = 0; i < BODY_STOPS.length - 1; i++) {
      if (t >= BODY_STOPS[i].t && t <= BODY_STOPS[i + 1].t) {
        a = BODY_STOPS[i];
        b = BODY_STOPS[i + 1];
        break;
      }
    }
    const f = (t - a.t) / (b.t - a.t || 1);
    return [
      Math.round(a.c[0] + (b.c[0] - a.c[0]) * f),
      Math.round(a.c[1] + (b.c[1] - a.c[1]) * f),
      Math.round(a.c[2] + (b.c[2] - a.c[2]) * f),
    ];
  }

  private bodyRgbaAt(y: number, alpha: number): string {
    const [r, g, b] = this.bodyRgbAt(y);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  private roundRectPath(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const ctx = this.ctx;
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  private drawDiamond(
    cx: number,
    cy: number,
    r: number,
    fill: string,
    filled: boolean,
  ): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r, cy);
    ctx.closePath();
    if (!filled) {
      ctx.strokeStyle = fill;
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.restore();
  }

  private drawLineIcon(
    kind: 'fecha' | 'lugar' | 'participantes',
    cx: number,
    cy: number,
    size: number,
  ): void {
    const ctx = this.ctx;
    const s = size / 28;
    ctx.save();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = Math.max(2, 2.4 * s);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (kind === 'fecha') {
      const w = 24 * s;
      const h = 22 * s;
      const x = cx - w / 2;
      const y = cy - h / 2;
      this.roundRectPath(x, y, w, h, 4.5 * s);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y + 7 * s);
      ctx.lineTo(x + w, y + 7 * s);
      ctx.moveTo(x + 6.5 * s, y - 2.5 * s);
      ctx.lineTo(x + 6.5 * s, y + 3 * s);
      ctx.moveTo(x + w - 6.5 * s, y - 2.5 * s);
      ctx.lineTo(x + w - 6.5 * s, y + 3 * s);
      ctx.stroke();
      ctx.beginPath();
      for (const dx of [6.5, 12, 17.5]) {
        for (const dy of [11.5, 16.5]) {
          ctx.moveTo(x + dx * s + 1.2 * s, y + dy * s);
          ctx.arc(x + dx * s, y + dy * s, 1.2 * s, 0, Math.PI * 2);
        }
      }
      ctx.fillStyle = GOLD;
      ctx.fill();
    } else if (kind === 'lugar') {
      ctx.beginPath();
      ctx.moveTo(cx, cy + 13 * s);
      ctx.bezierCurveTo(
        cx - 2 * s,
        cy + 9 * s,
        cx - 10 * s,
        cy + 3.5 * s,
        cx - 10 * s,
        cy - 3 * s,
      );
      ctx.bezierCurveTo(
        cx - 10 * s,
        cy - 9.5 * s,
        cx - 5.5 * s,
        cy - 13 * s,
        cx,
        cy - 13 * s,
      );
      ctx.bezierCurveTo(
        cx + 5.5 * s,
        cy - 13 * s,
        cx + 10 * s,
        cy - 9.5 * s,
        cx + 10 * s,
        cy - 3 * s,
      );
      ctx.bezierCurveTo(
        cx + 10 * s,
        cy + 3.5 * s,
        cx + 2 * s,
        cy + 9 * s,
        cx,
        cy + 13 * s,
      );
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy - 3 * s, 3.6 * s, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(cx - 5.2 * s, cy - 5.5 * s, 4.2 * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + 5.2 * s, cy - 5.5 * s, 4.2 * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 13 * s, cy + 11 * s);
      ctx.bezierCurveTo(
        cx - 13 * s,
        cy + 3.5 * s,
        cx - 9.5 * s,
        cy + 0.5 * s,
        cx - 5 * s,
        cy + 0.5 * s,
      );
      ctx.bezierCurveTo(
        cx - 0.5 * s,
        cy + 0.5 * s,
        cx + 3 * s,
        cy + 3.5 * s,
        cx + 3 * s,
        cy + 11 * s,
      );
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + 6 * s, cy + 0.8 * s);
      ctx.bezierCurveTo(
        cx + 10 * s,
        cy + 1.2 * s,
        cx + 13 * s,
        cy + 4 * s,
        cx + 13 * s,
        cy + 11 * s,
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawSparkle(x: number, y: number, r: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(255, 240, 190, .8)';
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(r * 0.16, -r * 0.16, r, 0);
    ctx.quadraticCurveTo(r * 0.16, r * 0.16, 0, r);
    ctx.quadraticCurveTo(-r * 0.16, r * 0.16, -r, 0);
    ctx.quadraticCurveTo(-r * 0.16, -r * 0.16, 0, -r);
    ctx.fill();
    ctx.restore();
  }

  private drawBaseBody(): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#1f0a0d';
    ctx.fillRect(0, 0, W, this.height);
    const g = ctx.createLinearGradient(0, BODY_Y0, 0, this.height);
    BODY_STOPS.forEach((s) => {
      g.addColorStop(s.t, `rgb(${s.c[0]},${s.c[1]},${s.c[2]})`);
    });
    ctx.fillStyle = g;
    ctx.fillRect(0, BODY_Y0, W, this.height - BODY_Y0);
  }

  private drawPosterHeader(): void {
    const img = this.defaultBg;
    if (!img) {
      this.drawCleanHeader();
      return;
    }
    const ctx = this.ctx;
    const cropH = 536;
    const drawH = Math.round(cropH * (W / img.naturalWidth));
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, drawH);
    ctx.clip();
    ctx.drawImage(img, 0, 0, img.naturalWidth, cropH, 0, 0, W, drawH);
    ctx.restore();

    const fadeStart = 624;
    const fadeEnd = drawH;
    const fg = ctx.createLinearGradient(0, fadeStart, 0, fadeEnd);
    fg.addColorStop(0, this.bodyRgbaAt(fadeEnd, 0));
    fg.addColorStop(0.35, this.bodyRgbaAt(fadeEnd, 0.1));
    fg.addColorStop(0.68, this.bodyRgbaAt(fadeEnd, 0.58));
    fg.addColorStop(1, this.bodyRgbaAt(fadeEnd, 1));
    ctx.fillStyle = fg;
    ctx.fillRect(0, fadeStart, W, fadeEnd - fadeStart + 1);
  }

  private drawCleanHeader(): void {
    const ctx = this.ctx;
    const topG = ctx.createLinearGradient(0, 0, 0, 620);
    topG.addColorStop(0, '#2d0d11');
    topG.addColorStop(1, 'rgba(33, 11, 14, 0)');
    ctx.fillStyle = topG;
    ctx.fillRect(0, 0, W, 620);

    const cx = W / 2;
    const cy = 248;
    const glow = ctx.createRadialGradient(cx, cy, 10, cx, cy, 520);
    glow.addColorStop(0, 'rgba(255, 222, 150, .95)');
    glow.addColorStop(0.18, 'rgba(240, 180, 95, .5)');
    glow.addColorStop(0.45, 'rgba(170, 80, 50, .18)');
    glow.addColorStop(1, 'rgba(33, 11, 14, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, 800);

    // Rayos de luz
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalCompositeOperation = 'lighter';
    const rayCount = 18;
    for (let i = 0; i < rayCount; i++) {
      const a = (i / rayCount) * Math.PI * 2 + 0.08;
      const spread = 0.05 + (i % 3) * 0.018;
      const len = i % 2 === 0 ? 430 : 320;
      ctx.beginPath();
      ctx.moveTo(
        Math.cos(a - spread * 0.32) * 70,
        Math.sin(a - spread * 0.32) * 70,
      );
      ctx.lineTo(Math.cos(a - spread) * len, Math.sin(a - spread) * len);
      ctx.lineTo(Math.cos(a + spread) * len, Math.sin(a + spread) * len);
      ctx.lineTo(
        Math.cos(a + spread * 0.32) * 70,
        Math.sin(a + spread * 0.32) * 70,
      );
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 214, 140, .075)';
      ctx.fill();
    }
    ctx.restore();

    // Aros de agua
    ctx.save();
    ctx.translate(cx, cy + 12);
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(0, 0, 205 - i * 38, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(190, 225, 255, ${0.2 - i * 0.045})`;
      ctx.lineWidth = 10 - i * 2;
      ctx.stroke();
    }
    ctx.restore();

    // Cruz dorada
    ctx.save();
    ctx.shadowColor = 'rgba(255, 205, 120, .55)';
    ctx.shadowBlur = 40;
    const crossGrad = ctx.createLinearGradient(0, cy - 170, 0, cy + 170);
    crossGrad.addColorStop(0, '#fff2c9');
    crossGrad.addColorStop(0.5, '#e6b65c');
    crossGrad.addColorStop(1, '#b7842e');
    ctx.fillStyle = crossGrad;
    this.roundRectPath(cx - 26, cy - 170, 52, 330, 10);
    ctx.fill();
    this.roundRectPath(cx - 112, cy - 102, 224, 52, 10);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255, 248, 220, .35)';
    this.roundRectPath(cx - 18, cy - 158, 10, 300, 5);
    ctx.fill();
    this.roundRectPath(cx - 100, cy - 94, 190, 8, 4);
    ctx.fill();
    ctx.restore();

    // Destellos
    const sparkles: Array<[number, number, number]> = [
      [cx - 190, cy - 150, 4],
      [cx + 210, cy - 40, 5],
      [cx - 250, cy + 80, 3],
      [cx + 230, cy + 120, 3],
      [cx - 120, cy + 190, 3],
      [cx + 140, cy - 190, 4],
      [cx, cy - 215, 5],
      [cx + 90, cy + 200, 2.5],
      [cx - 300, cy - 60, 2.5],
    ];
    sparkles.forEach(([x, y, r]) => this.drawSparkle(x, y, r * 2.2));

    // Fundido hacia el cuerpo
    const fade = ctx.createLinearGradient(0, 470, 0, 660);
    fade.addColorStop(0, this.bodyRgbaAt(660, 0));
    fade.addColorStop(1, this.bodyRgbaAt(660, 1));
    ctx.fillStyle = fade;
    ctx.fillRect(0, 470, W, 191);
  }

  private drawCustomBackground(): void {
    const ctx = this.ctx;
    const img = this.customBg;
    if (!img) {
      this.drawBaseBody();
      return;
    }
    const ir = img.naturalWidth / img.naturalHeight;
    const cr = W / this.height;
    let sw: number;
    let sh: number;
    let sx: number;
    let sy: number;
    if (ir > cr) {
      sh = img.naturalHeight;
      sw = sh * cr;
      sx = (img.naturalWidth - sw) / 2;
      sy = 0;
    } else {
      sw = img.naturalWidth;
      sh = sw / cr;
      sx = 0;
      sy = (img.naturalHeight - sh) / 2;
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, this.height);

    ctx.fillStyle = `rgba(20, 6, 9, ${this.scrim})`;
    ctx.fillRect(0, 0, W, this.height);

    const vg = ctx.createLinearGradient(0, 0, 0, this.height);
    vg.addColorStop(0, 'rgba(14, 4, 6, .38)');
    vg.addColorStop(0.32, 'rgba(14, 4, 6, 0)');
    vg.addColorStop(0.68, 'rgba(14, 4, 6, 0)');
    vg.addColorStop(1, 'rgba(14, 4, 6, .48)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, this.height);
  }

  private drawFrame(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = 'rgba(226, 188, 110, .55)';
    ctx.lineWidth = 2.5;
    this.roundRectPath(24, 24, W - 48, this.height - 48, 12);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(226, 188, 110, .2)';
    ctx.lineWidth = 1.5;
    this.roundRectPath(35, 35, W - 70, this.height - 70, 8);
    ctx.stroke();
    this.drawDiamond(24, 24, 7, '#e2bc6e', true);
    this.drawDiamond(W - 24, 24, 7, '#e2bc6e', true);
    this.drawDiamond(24, this.height - 24, 7, '#e2bc6e', true);
    this.drawDiamond(W - 24, this.height - 24, 7, '#e2bc6e', true);
    ctx.restore();
  }

  private wrapPlain(text: string, font: string, maxW: number): string[] {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = font;
    const words = String(text)
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .filter(Boolean);
    const lines: string[] = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? cur + ' ' + w : w;
      if (!cur || ctx.measureText(test).width <= maxW) cur = test;
      else {
        lines.push(cur);
        cur = w;
      }
    }
    if (cur) lines.push(cur);
    ctx.restore();
    return lines;
  }

  private fitPlain(text: string, opts: FitPlainOpts): FitPlainResult {
    const {
      family,
      weight,
      maxSize,
      minSize,
      maxWidth,
      maxLines,
      lh = 1.28,
    } = opts;
    const ctx = this.ctx;
    let size = maxSize;
    let lines: string[] = [];
    for (; size >= minSize; size -= 2) {
      const font = `${weight} ${size}px ${family}`;
      lines = this.wrapPlain(text, font, maxWidth);
      if (lines.length <= maxLines) break;
    }
    if (size < minSize) size = minSize;
    const font = `${weight} ${size}px ${family}`;
    if (lines.length > maxLines) {
      ctx.save();
      ctx.font = font;
      lines = lines.slice(0, maxLines);
      let last = lines[maxLines - 1];
      while (
        last.length > 1 &&
        ctx.measureText(last + '…').width > maxWidth
      ) {
        last = last.slice(0, -1);
      }
      lines[maxLines - 1] = last.trimEnd() + '…';
      ctx.restore();
    }
    const lineHeight = Math.round(size * lh);
    return {
      font,
      size,
      lines,
      lineHeight,
      height: size + (lines.length - 1) * lineHeight,
    };
  }

  private wrapTokens(tokens: TokenColor[], maxW: number): WrappedLine[] {
    const ctx = this.ctx;
    const lines: WrappedLine[] = [];
    let cur: TokenColor[] = [];
    let curW = 0;
    ctx.save();
    for (const t of tokens) {
      ctx.font = t.font;
      const ww = ctx.measureText(t.w).width;
      const sp = ctx.measureText(' ').width;
      const add = cur.length ? sp + ww : ww;
      if (cur.length && curW + add > maxW) {
        lines.push({ tokens: cur, width: curW });
        const nt = t.wNoDot
          ? { ...t, w: t.wNoDot, wNoDot: null }
          : t;
        ctx.font = nt.font;
        cur = [nt];
        curW = ctx.measureText(nt.w).width;
      } else {
        cur.push(t);
        curW += add;
      }
    }
    if (cur.length) lines.push({ tokens: cur, width: curW });
    ctx.restore();
    return lines;
  }

  private layoutParticipants(
    list: RenderParticipante[],
    cols: number,
    scale: number,
    availW: number,
  ): ParticipantLayout {
    const colGap = Math.round(22 * Math.max(0.65, Math.min(1, scale)));
    const rowGap = Math.round(12 * Math.max(0.5, Math.min(1, scale)));
    const cellW = (availW - colGap * (cols - 1)) / cols;
    const nameSize = Math.max(11, Math.round(30 * scale));
    const roleSize = Math.max(9, Math.round(21 * scale));
    const lineHeight = Math.round(nameSize * 1.34);
    const bulletW = 22 + Math.round(6 * scale);
    const textW = cellW - bulletW;
    const cells: ParticipantCell[] = list.map((entry) => {
      const tokens: TokenColor[] = [];
      (entry.nombre || '')
        .split(/\s+/)
        .filter(Boolean)
        .forEach((w) => {
          tokens.push({
            w,
            font: `700 ${nameSize}px ${FONT_BODY}`,
            color: CREAM,
          });
        });
      const rol = entry.rol?.trim() ?? '';
      if (rol) {
        rol
          .split(/\s+/)
          .filter(Boolean)
          .forEach((w, i) => {
            tokens.push({
              w: i === 0 ? '· ' + w : w,
              wNoDot: i === 0 ? w : null,
              font: `500 ${roleSize}px ${FONT_BODY}`,
              color: GOLD,
            });
          });
      }
      const lines = this.wrapTokens(tokens, textW);
      const h = Math.max(nameSize, lines.length * lineHeight);
      const maxLineW = lines.reduce((m, l) => Math.max(m, l.width), 0);
      return { entry, lines, height: h, maxLineW };
    });
    const rows: ParticipantRow[] = [];
    for (let i = 0; i < cells.length; i += cols) {
      const rowCells = cells.slice(i, i + cols);
      rows.push({
        cells: rowCells,
        height: Math.max(...rowCells.map((c) => c.height)),
      });
    }
    const totalH =
      rows.reduce((s, r) => s + r.height, 0) +
      rowGap * Math.max(0, rows.length - 1);
    const usedW = cells.length
      ? Math.max(...cells.map((c) => c.maxLineW + bulletW))
      : 0;
    return {
      cols,
      scale,
      cellW,
      colGap,
      rowGap,
      nameSize,
      roleSize,
      lineHeight,
      bulletW,
      rows,
      height: totalH,
      usedW,
    };
  }

  private chooseParticipantLayout(
    list: RenderParticipante[],
    availW: number,
    availH: number,
  ): ParticipantLayout {
    const n = list.length;
    let colOptions: number[];
    if (n === 1) colOptions = [1];
    else if (n <= 3) colOptions = [n];
    else if (n <= 6) colOptions = [2];
    else colOptions = [2, 3];

    let best: (ParticipantLayout & { score: number }) | null = null;
    for (const cols of colOptions) {
      let chosen: ParticipantLayout | null = null;
      for (let scale = 1.15; scale >= 0.34; scale -= 0.05) {
        const lay = this.layoutParticipants(list, cols, scale, availW);
        if (lay.height <= availH) {
          chosen = lay;
          break;
        }
      }
      if (!chosen) chosen = this.layoutParticipants(list, cols, 0.34, availW);
      const score = chosen.scale - (cols - 1) * 0.055;
      if (!best || score > best.score) {
        best = { ...chosen, score };
      }
    }
    const result: ParticipantLayout = best ?? {
      cols: 1,
      scale: 0.34,
      cellW: availW,
      colGap: 0,
      rowGap: 0,
      nameSize: 11,
      roleSize: 9,
      lineHeight: 15,
      bulletW: 24,
      rows: [],
      height: 0,
      usedW: 0,
    };
    return result;
  }

  private drawTitleBlock(fit: FitPlainResult, top: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = fit.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const grad = ctx.createLinearGradient(0, top, 0, top + fit.height);
    grad.addColorStop(0, '#fbeab5');
    grad.addColorStop(0.5, '#efd083');
    grad.addColorStop(1, '#c99a3f');
    ctx.fillStyle = grad;
    ctx.shadowColor = 'rgba(0,0,0,.55)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    ctx.letterSpacing = '1px';
    fit.lines.forEach((line, i) => {
      ctx.fillText(line, W / 2, top + fit.size + i * fit.lineHeight, 920);
    });
    ctx.restore();
  }

  private drawDividerLine(cy: number, half: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = 'rgba(233,198,124,.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(W / 2 - half, cy);
    ctx.lineTo(W / 2 - 18, cy);
    ctx.moveTo(W / 2 + 18, cy);
    ctx.lineTo(W / 2 + half, cy);
    ctx.stroke();
    this.drawDiamond(W / 2, cy, 7, GOLD, true);
    this.drawDiamond(W / 2 - 18, cy, 3, 'rgba(233,198,124,.85)', true);
    this.drawDiamond(W / 2 + 18, cy, 3, 'rgba(233,198,124,.85)', true);
    ctx.restore();
  }

  private drawMotiveBlock(fit: FitPlainResult, top: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = fit.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#f8eedb';
    ctx.shadowColor = 'rgba(0,0,0,.4)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    fit.lines.forEach((line, i) => {
      ctx.fillText(line, W / 2, top + fit.size + i * fit.lineHeight, 880);
    });
    ctx.restore();
  }

  private drawDetailsBlock(fits: FitPlainResult[], top: number): void {
    const ctx = this.ctx;
    let y = top;
    const kinds: Array<'fecha' | 'lugar'> = [];
    if (this.input.fecha_texto?.trim()) kinds.push('fecha');
    if (this.input.lugar?.trim()) kinds.push('lugar');
    fits.forEach((fit, index) => {
      ctx.save();
      ctx.font = fit.font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#edd6a2';
      fit.lines.forEach((line, i) => {
        ctx.fillText(line, W / 2, y + fit.size + i * fit.lineHeight, 860);
      });
      const firstW = ctx.measureText(fit.lines[0] ?? '').width;
      if (this.mostrarIconos) {
        this.drawLineIcon(
          kinds[index] ?? 'fecha',
          W / 2 - firstW / 2 - 25,
          y + fit.size * 0.52,
          27,
        );
      } else {
        this.drawDiamond(
          W / 2 - firstW / 2 - 18,
          y + fit.size * 0.62,
          6,
          GOLD,
          true,
        );
      }
      ctx.restore();
      y += fit.height + 6;
    });
  }

  private drawParticipantsHeading(top: number): void {
    const ctx = this.ctx;
    const label = 'PARTICIPANTES';
    const midY = top + 18;
    ctx.save();
    ctx.font = `700 26px ${FONT_DISPLAY}`;
    ctx.letterSpacing = '5px';
    ctx.fillStyle = '#e9c67c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, W / 2, midY);
    const tw = ctx.measureText(label).width;
    const gap = 26;
    ctx.strokeStyle = 'rgba(233,198,124,.5)';
    ctx.lineWidth = 1.8;
    const lineInicio = this.mostrarIconos ? MARGIN + 46 : MARGIN + 14;
    ctx.beginPath();
    ctx.moveTo(lineInicio, midY);
    ctx.lineTo(W / 2 - tw / 2 - gap, midY);
    ctx.moveTo(W / 2 + tw / 2 + gap, midY);
    ctx.lineTo(W - MARGIN - 14, midY);
    ctx.stroke();
    if (this.mostrarIconos) {
      this.drawLineIcon('participantes', MARGIN + 25, midY, 25);
    }
    this.drawDiamond(
      W / 2 - tw / 2 - gap,
      midY,
      4,
      'rgba(233,198,124,.85)',
      true,
    );
    this.drawDiamond(
      W / 2 + tw / 2 + gap,
      midY,
      4,
      'rgba(233,198,124,.85)',
      true,
    );
    ctx.restore();
  }

  private drawParticipantRows(lay: ParticipantLayout, top: number): void {
    const ctx = this.ctx;
    let y = top;
    const single = lay.rows.length === 1 && lay.rows[0].cells.length === 1;
    const baseX = single
      ? MARGIN + Math.max(0, (CONTENT_W - lay.usedW) / 2)
      : MARGIN;
    lay.rows.forEach((row) => {
      row.cells.forEach((cell, ci) => {
        const x = baseX + ci * (lay.cellW + lay.colGap);
        this.drawDiamond(
          x + 7,
          y + lay.nameSize * 0.6,
          Math.max(3.2, 6 * lay.scale),
          GOLD,
          true,
        );
        let baseline = y + lay.nameSize;
        cell.lines.forEach((line) => {
          let tx = x + lay.bulletW;
          line.tokens.forEach((t) => {
            ctx.font = t.font;
            ctx.fillStyle = t.color;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'alphabetic';
            ctx.fillText(t.w, tx, baseline);
            ctx.font = t.font;
            tx += ctx.measureText(t.w).width + ctx.measureText(' ').width;
          });
          baseline += lay.lineHeight;
        });
      });
      y += row.height + lay.rowGap;
    });
  }

  private drawFooter(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = `600 20px ${FONT_BODY}`;
    ctx.letterSpacing = '2px';
    ctx.fillStyle = 'rgba(233,198,124,.6)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const ft = 'SOCIEDAD DE JÓVENES SAN PABLO';
    ctx.fillText(ft, W / 2, this.height - 44);
    const fw = ctx.measureText(ft).width;
    const lineY = this.height - 51;
    ctx.strokeStyle = 'rgba(233,198,124,.32)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(MARGIN + 60, lineY);
    ctx.lineTo(W / 2 - fw / 2 - 24, lineY);
    ctx.moveTo(W / 2 + fw / 2 + 24, lineY);
    ctx.lineTo(W - MARGIN - 60, lineY);
    ctx.stroke();
    ctx.restore();
  }

  private getSelected(): RenderParticipante[] {
    return (this.input.participantes ?? []).filter(
      (p) => p.seleccionado !== false,
    );
  }

  private getContentMetrics(): ContentMetrics {
    const mode = this.bgMode;
    const topStart =
      mode === 'poster' ? 696 : mode === 'clean' ? 596 : 126;
    const titleText = this.input.titulo?.trim() || 'COMUNICADO OFICIAL';
    const motiveText = this.input.motivo?.trim() ?? '';
    const fechaText = this.input.fecha_texto?.trim() ?? '';
    const lugarText = this.input.lugar?.trim() ?? '';
    const selected = this.getSelected();

    const titleFit = this.fitPlain(titleText, {
      family: FONT_DISPLAY,
      weight: '700',
      maxSize: 60,
      minSize: 36,
      maxWidth: 916,
      maxLines: 2,
      lh: 1.14,
    });
    const motiveFit = motiveText
      ? this.fitPlain(motiveText, {
          family: FONT_BODY,
          weight: '600',
          maxSize: 38,
          minSize: 24,
          maxWidth: 880,
          maxLines: 3,
          lh: 1.34,
        })
      : null;
    const detailFits: FitPlainResult[] = [];
    if (fechaText) {
      detailFits.push(
        this.fitPlain(fechaText, {
          family: FONT_BODY,
          weight: '600',
          maxSize: 30,
          minSize: 20,
          maxWidth: 840,
          maxLines: 2,
          lh: 1.3,
        }),
      );
    }
    if (lugarText) {
      detailFits.push(
        this.fitPlain(lugarText, {
          family: FONT_BODY,
          weight: '600',
          maxSize: 30,
          minSize: 20,
          maxWidth: 840,
          maxLines: 2,
          lh: 1.3,
        }),
      );
    }
    const detailH =
      detailFits.reduce((s, f) => s + f.height, 0) +
      Math.max(0, detailFits.length - 1) * 6;

    const DIV_H = 32;
    const blocks: Array<{ type: string; h: number; gap: number }> = [];
    blocks.push({ type: 'title', h: titleFit.height, gap: 0 });
    blocks.push({ type: 'divider', h: DIV_H, gap: 2 });
    if (motiveFit) blocks.push({ type: 'motive', h: motiveFit.height, gap: 0 });
    if (detailFits.length) {
      blocks.push({
        type: 'details',
        h: detailH,
        gap: motiveFit ? 16 : 6,
      });
    }
    const fixedH = blocks.reduce((s, b) => s + b.gap + b.h, 0);
    return {
      topStart,
      titleFit,
      motiveFit,
      detailFits,
      blocks,
      fixedH,
      selected,
    };
  }

  private computeTargetHeight(m: ContentMetrics): number {
    if (!m.selected.length) return BASE_H;
    const baseRowsAvail =
      BASE_H -
      BOTTOM_RESERVED -
      m.topStart -
      m.fixedH -
      PART_GAP -
      PART_HEAD_H -
      PART_HEAD_SUB;
    const safeAvail = Math.max(40, baseRowsAvail);
    const baseLay = this.chooseParticipantLayout(
      m.selected,
      CONTENT_W,
      safeAvail,
    );
    if (baseLay.height <= safeAvail && baseLay.scale >= 0.78) return BASE_H;

    const n = m.selected.length;
    const colOpts =
      n === 1 ? [1] : n <= 3 ? [n] : n <= 6 ? [2] : [2, 3];
    let minRowsH = Infinity;
    for (const cols of colOpts) {
      const lay = this.layoutParticipants(m.selected, cols, 0.8, CONTENT_W);
      minRowsH = Math.min(minRowsH, lay.height);
    }
    const needed =
      m.topStart +
      m.fixedH +
      PART_GAP +
      PART_HEAD_H +
      PART_HEAD_SUB +
      minRowsH +
      BOTTOM_RESERVED +
      6;
    return Math.min(2600, Math.max(BASE_H, Math.ceil(needed / 10) * 10));
  }

  private drawContent(m: ContentMetrics): void {
    const totalAvail = this.height - BOTTOM_RESERVED - m.topStart;
    let part: { lay: ParticipantLayout; h: number } | null = null;
    if (m.selected.length) {
      const availRows =
        totalAvail - m.fixedH - PART_GAP - PART_HEAD_H - PART_HEAD_SUB;
      const lay = this.chooseParticipantLayout(
        m.selected,
        CONTENT_W,
        Math.max(40, availRows),
      );
      part = { lay, h: PART_HEAD_H + PART_HEAD_SUB + lay.height };
    }

    const totalH = m.fixedH + (part ? PART_GAP + part.h : 0);
    const leftover = Math.max(0, totalAvail - totalH);
    const numGaps = Math.max(0, m.blocks.length - 1 + (part ? 1 : 0));
    const topPad = Math.min(leftover * 0.38, 96);
    const gapExtra = numGaps
      ? Math.min(Math.max(((leftover - topPad) * 0.68) / numGaps, 0), 18)
      : 0;

    let y = m.topStart + topPad;
    m.blocks.forEach((b, i) => {
      y += b.gap + (i > 0 ? gapExtra : 0);
      if (b.type === 'title') this.drawTitleBlock(m.titleFit, y);
      else if (b.type === 'divider')
        this.drawDividerLine(y + b.h / 2, 140);
      else if (b.type === 'motive' && m.motiveFit)
        this.drawMotiveBlock(m.motiveFit, y);
      else if (b.type === 'details') this.drawDetailsBlock(m.detailFits, y);
      y += b.h;
    });
    if (part) {
      y += PART_GAP + gapExtra;
      this.drawParticipantsHeading(y);
      this.drawParticipantRows(part.lay, y + PART_HEAD_H + PART_HEAD_SUB);
    }
  }

  render(): { buffer: Buffer; height: number } {
    const metrics = this.getContentMetrics();
    const targetH = this.computeTargetHeight(metrics);
    if (targetH !== this.height) {
      this.height = targetH;
      this.canvas.height = targetH;
    }
    const ctx = this.ctx;
    ctx.clearRect(0, 0, W, this.height);
    const mode = this.bgMode;
    if (mode === 'custom' && this.customBg) {
      this.drawCustomBackground();
    } else {
      this.drawBaseBody();
      if (mode === 'poster' && this.defaultBg) this.drawPosterHeader();
      else this.drawCleanHeader();
    }
    this.drawFrame();
    this.drawContent(metrics);
    this.drawFooter();
    return { buffer: this.canvas.toBuffer('image/png'), height: this.height };
  }
}

@Injectable()
export class ComunicadoRendererService {
  private readonly logger = new Logger(ComunicadoRendererService.name);
  private fontsRegistered = false;
  private defaultBgPromise: Promise<Image | null> | null = null;

  private resolverAssetsDir(): string | null {
    const candidatos = [
      path.resolve(process.cwd(), 'assets'),
      path.resolve(process.cwd(), 'dist', 'assets'),
      path.resolve(__dirname, '..', '..', '..', '..', 'assets'),
      path.resolve(__dirname, '..', '..', '..', 'assets'),
      path.resolve(process.cwd(), '..', 'assets'),
      path.resolve(process.cwd(), '..', '..', 'assets'),
    ];
    for (const dir of candidatos) {
      if (fs.existsSync(path.join(dir, 'default-bg.jpg'))) return dir;
    }
    return null;
  }

  private registrarFuentes(): void {
    if (this.fontsRegistered) return;
    this.fontsRegistered = true;
    const assets = this.resolverAssetsDir();
    if (!assets) {
      this.logger.warn(
        'No se encontró la carpeta assets: los comunicados usarán fuentes del sistema.',
      );
      return;
    }
    const fuentes: Array<{ archivo: string; alias: string; peso: string }> = [
      { archivo: 'fonts/Cinzel.ttf', alias: 'Cinzel', peso: '400 900' },
      { archivo: 'fonts/Inter.ttf', alias: 'Inter', peso: '100 900' },
    ];
    for (const f of fuentes) {
      const ruta = path.join(assets, f.archivo);
      if (!fs.existsSync(ruta)) continue;
      try {
        GlobalFonts.registerFromPath(ruta, f.alias, { weight: f.peso });
      } catch (error) {
        this.logger.warn(
          `No se pudo registrar la fuente ${f.alias}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
  }

  private async cargarImagenPorDefecto(): Promise<Image | null> {
    if (!this.defaultBgPromise) {
      this.defaultBgPromise = (async () => {
        const assets = this.resolverAssetsDir();
        if (!assets) return null;
        const ruta = path.join(assets, 'default-bg.jpg');
        if (!fs.existsSync(ruta)) return null;
        try {
          return await loadImage(fs.readFileSync(ruta));
        } catch (error) {
          this.logger.warn(
            `No se pudo cargar la imagen de fondo: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
          return null;
        }
      })();
    }
    return this.defaultBgPromise;
  }

  private dataUrlABuffer(dataUrl: string): Buffer {
    const m = dataUrl.match(
      /^data:image\/(?:png|jpe?g|webp);base64,([A-Za-z0-9+/=\s]+)$/i,
    );
    if (!m) {
      throw new BadRequestException(
        'La imagen personalizada debe ser un archivo PNG, JPG o WEBP válido.',
      );
    }
    try {
      return Buffer.from(m[1].replace(/\s/g, ''), 'base64');
    } catch {
      throw new BadRequestException('No se pudo leer la imagen personalizada.');
    }
  }

  private nombreArchivo(input: RenderComunicadoInput): string {
    const chosen = (input.participantes ?? [])
      .filter((p) => p.seleccionado !== false)
      .map((p) => p.nombre)
      .filter(Boolean);
    const base = chosen.length
      ? chosen.join('_')
      : input.titulo?.trim() || 'comunicado_oficial';
    const slug = slugComunicado(base).slice(0, 70).replace(/_+$/, '');
    return `comunicado_${slug || 'oficial'}.png`;
  }

  async render(input: RenderComunicadoInput): Promise<RenderComunicadoResult> {
    this.registrarFuentes();
    const defaultBg =
      input.bg_mode === 'poster' || !input.bg_mode
        ? await this.cargarImagenPorDefecto()
        : null;

    let customBg: Image | null = null;
    if (input.bg_mode === 'custom' && input.bg_custom) {
      const buffer = this.dataUrlABuffer(input.bg_custom);
      try {
        customBg = await loadImage(buffer);
      } catch {
        throw new BadRequestException(
          'No se pudo interpretar la imagen personalizada como fondo.',
        );
      }
    }

    const poster = new PosterCanvas(input, defaultBg, customBg);
    const { buffer, height } = poster.render();
    const mensaje = generarMensajeComunicado({
      titulo: input.titulo,
      motivo: input.motivo,
      fecha_texto: input.fecha_texto,
      lugar: input.lugar,
      participantes: input.participantes,
    });

    return {
      buffer,
      width: W,
      height,
      filename: this.nombreArchivo(input),
      mime: 'image/png',
      mensaje,
    };
  }
}

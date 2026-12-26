import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import * as Handlebars from 'handlebars';
import * as nodemailer from 'nodemailer';

export type MailDriver = 'smtp' | 'resend' | 'log';

interface EnviarCorreoInput {
  to: string;
  subject: string;
  template: string;
  context: Record<string, unknown>;
}

export interface EnviarCorreoResult {
  id: string;
  driver: MailDriver;
  to: string;
  subject: string;
  previewHtml?: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private templatesDir: string | null = null;
  private readonly cache = new Map<string, Handlebars.TemplateDelegate>();

  constructor(private readonly configService: ConfigService) {}

  private get env(): string {
    return this.configService.get<string>('MAIL_DRIVER', 'auto').toLowerCase();
  }

  private get from(): string {
    return (
      this.configService.get<string>('MAIL_FROM') ||
      'Dynameis <no-reply@dynameis.local>'
    );
  }

  private get smtpConfig() {
    const host = this.configService.get<string>('SMTP_HOST') || '';
    const user = this.configService.get<string>('SMTP_USER') || '';
    const pass = this.configService.get<string>('SMTP_PASS') || '';
    const port = parseInt(this.configService.get<string>('SMTP_PORT', '587'), 10);
    const secure = this.configService.get<string>('SMTP_SECURE', 'false') === 'true';
    return { host, user, pass, port, secure };
  }

  private get resendKey(): string {
    return this.configService.get<string>('RESEND_API_KEY') || '';
  }

  getDriver(): MailDriver {
    const smtp = this.smtpConfig;
    const smtpListo = Boolean(smtp.host && smtp.user && smtp.pass);
    const resendListo = Boolean(this.resendKey);
    if (this.env === 'smtp' && smtpListo) return 'smtp';
    if (this.env === 'resend' && resendListo) return 'resend';
    if (this.env === 'log') return 'log';
    if (this.env === 'auto' || !this.env) {
      if (smtpListo) return 'smtp';
      if (resendListo) return 'resend';
      return 'log';
    }
    return smtpListo ? 'smtp' : resendListo ? 'resend' : 'log';
  }

  estado() {
    const smtp = this.smtpConfig;
    const driver = this.getDriver();
    return {
      driver,
      from: this.from,
      smtpConfigurado: Boolean(smtp.host && smtp.user && smtp.pass),
      resendConfigurado: Boolean(this.resendKey),
      modoDesarrollo: driver === 'log',
      mensaje:
        driver === 'log'
          ? 'No hay SMTP ni Resend configurados: los correos se registran en el log y se muestra una vista previa.'
          : driver === 'smtp'
            ? 'Enviando por SMTP.'
            : 'Enviando por Resend.',
    };
  }

  private resolverDirectorioPlantillas(): string {
    if (this.templatesDir) return this.templatesDir;
    const candidatos = [
      path.resolve(process.cwd(), 'src', 'mail', 'templates'),
      path.resolve(process.cwd(), 'dist', 'mail', 'templates'),
      path.resolve(__dirname, 'templates'),
      path.resolve(__dirname, '..', '..', 'mail', 'templates'),
      path.resolve(__dirname, '..', 'mail', 'templates'),
      path.resolve(process.cwd(), '..', 'src', 'mail', 'templates'),
      path.resolve(process.cwd(), '..', 'dist', 'mail', 'templates'),
    ];
    for (const dir of candidatos) {
      if (fs.existsSync(path.join(dir, 'base.hbs'))) {
        this.templatesDir = dir;
        return dir;
      }
    }
    throw new ServiceUnavailableException(
      'No se encontraron las plantillas de correo de Dynameis.',
    );
  }

  private compilar(nombreArchivo: string): Handlebars.TemplateDelegate {
    const cacheKey = `${this.resolverDirectorioPlantillas()}::${nombreArchivo}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;
    const contenido = fs.readFileSync(
      path.join(this.resolverDirectorioPlantillas(), nombreArchivo),
      'utf8',
    );
    const compilada = Handlebars.compile(contenido, { noEscape: false });
    this.cache.set(cacheKey, compilada);
    return compilada;
  }

  render(template: string, context: Record<string, unknown>): string {
    const bodyTemplate = this.compilar(`${template}.hbs`);
    const body = bodyTemplate(context);
    const baseTemplate = this.compilar('base.hbs');
    return baseTemplate({ ...context, body });
  }

  async enviar(input: EnviarCorreoInput): Promise<EnviarCorreoResult> {
    const html = this.render(input.template, {
      ...input.context,
      subject: input.subject,
      appUrl: this.configService.get<string>('PUBLIC_APP_URL', 'http://localhost:5173'),
    });

    const driver = this.getDriver();

    if (driver === 'smtp') {
      return this.enviarSmtp(input, html);
    }
    if (driver === 'resend') {
      return this.enviarResend(input, html);
    }

    this.logger.log(
      `[CORREO:LOG] Para: ${input.to} | Asunto: ${input.subject} | Plantilla: ${input.template}`,
    );
    return {
      id: `log-${Date.now()}`,
      driver: 'log',
      to: input.to,
      subject: input.subject,
      previewHtml: html,
    };
  }

  private async enviarSmtp(
    input: EnviarCorreoInput,
    html: string,
  ): Promise<EnviarCorreoResult> {
    const smtp = this.smtpConfig;
    try {
      const transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        auth: { user: smtp.user, pass: smtp.pass },
      });
      const info = await transporter.sendMail({
        from: this.from,
        to: input.to,
        subject: input.subject,
        html,
      });
      this.logger.log(`Correo enviado por SMTP a ${input.to}: ${info.messageId}`);
      return {
        id: info.messageId ?? `smtp-${Date.now()}`,
        driver: 'smtp',
        to: input.to,
        subject: input.subject,
      };
    } catch (error) {
      const detalle = error instanceof Error ? error.message : String(error);
      this.logger.error(`Fallo SMTP al enviar a ${input.to}: ${detalle}`);
      throw new ServiceUnavailableException(
        `No se pudo enviar el correo por SMTP: ${detalle}`,
      );
    }
  }

  private async enviarResend(
    input: EnviarCorreoInput,
    html: string,
  ): Promise<EnviarCorreoResult> {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: this.from,
          to: [input.to],
          subject: input.subject,
          html,
        }),
      });
      if (!response.ok) {
        const detalle = await response.text();
        throw new Error(`Resend respondió ${response.status}: ${detalle}`);
      }
      const data = (await response.json()) as { id?: string };
      this.logger.log(`Correo enviado por Resend a ${input.to}: ${data.id ?? ''}`);
      return {
        id: data.id ?? `resend-${Date.now()}`,
        driver: 'resend',
        to: input.to,
        subject: input.subject,
      };
    } catch (error) {
      const detalle = error instanceof Error ? error.message : String(error);
      this.logger.error(`Fallo Resend al enviar a ${input.to}: ${detalle}`);
      throw new ServiceUnavailableException(
        `No se pudo enviar el correo por Resend: ${detalle}`,
      );
    }
  }

  enviarBienvenida(datos: {
    to: string;
    nombre: string;
    password: string;
    rol: string;
    url?: string;
  }) {
    return this.enviar({
      to: datos.to,
      subject: 'Bienvenido/a a Dynameis · Sociedad de Jóvenes San Pablo',
      template: 'bienvenida',
      context: {
        nombre: datos.nombre,
        email: datos.to,
        password: datos.password,
        rol: datos.rol,
        url: datos.url ?? this.configService.get<string>('PUBLIC_APP_URL', ''),
      },
    });
  }

  enviarRecuperacion(datos: {
    to: string;
    nombre: string;
    codigo: string;
    minutos: number;
  }) {
    return this.enviar({
      to: datos.to,
      subject: 'Código de recuperación · Dynameis',
      template: 'recuperacion',
      context: { nombre: datos.nombre, codigo: datos.codigo, minutos: datos.minutos },
    });
  }

  enviarCambioPassword(datos: { to: string; nombre: string }) {
    const fecha = new Date().toLocaleString('es-BO', {
      dateStyle: 'long',
      timeStyle: 'short',
    });
    return this.enviar({
      to: datos.to,
      subject: 'Tu contraseña de Dynameis fue actualizada',
      template: 'cambio-password',
      context: { nombre: datos.nombre, fecha },
    });
  }

  enviarPrueba(to: string) {
    const fecha = new Date().toLocaleString('es-BO', {
      dateStyle: 'long',
      timeStyle: 'short',
    });
    return this.enviar({
      to,
      subject: 'Correo de prueba · Dynameis',
      template: 'prueba',
      context: { fecha, driver: this.getDriver() },
    });
  }
}

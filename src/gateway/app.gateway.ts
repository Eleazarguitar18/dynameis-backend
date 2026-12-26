import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server } from 'socket.io';

export interface DataChangedPayload {
  entity: string;
  action: string;
  id?: number;
  timestamp: string;
}

@WebSocketGateway({
  cors: { origin: true, credentials: true },
})
export class AppGateway {
  @WebSocketServer()
  server?: Server;

  emit(event: string, payload: unknown): void {
    this.server?.emit(event, payload);
  }

  notifyDataChange(entity: string, action: string, id?: number): void {
    this.emit('dataChanged', {
      entity,
      action,
      id,
      timestamp: new Date().toISOString(),
    } satisfies DataChangedPayload);
  }
}

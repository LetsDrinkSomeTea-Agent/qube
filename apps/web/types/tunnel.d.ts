import type { TunnelModel } from 'api/src/modules/tunnel/model';

export type TunnelStatus = TunnelModel.status;
export type TunnelState = TunnelModel.state;
export type TunnelSaveRequest = TunnelModel.saveBody;
export type ServerOutside = TunnelStatus['serversOutside'][number];
export type OutsideReason = ServerOutside['reasons'][number];

export type { MinecraftServerRequest as RequestType } from '@/lib/api';

export interface ContainerCardProps {
  name: string;
  id: string;
  image: string;
  environment: {
    [x: string]: string;
  };
  labels: {
    'qube.server.game'?: string | undefined;
    'qube.server.name'?: string | undefined;
    'qube.server.domain'?: string | undefined;
    'qube.server.datapath'?: string | undefined;
  };
  ports: string[];
  containerName: string;
  domain: string | null;
  attachedNetworks: string[];
  createdAt: string;
  startedAt: string;
  status: string;
}

import { NivelAlerta } from '@/modules/alertas/enums/nivel-alerta.enum';
import { FonteStatusResponseDto } from '@/modules/paineis/fonte-status/dto/fonte-status-response.dto';

// Contrato do MOD-005 (DEC-038, DEC-048, TASK-062, TASK-085).
export class LimiteDistritoDto {
  type!: 'MultiPolygon';
  /** Longitude/latitude (WGS84), na ordem do GeoJSON */
  coordinates!: number[][][][];
}

export class DistritoMapaDto {
  /** "DS I" a "DS VIII" */
  nome!: string;
  /** Número do Distrito Sanitário, 1 a 8 */
  numero!: number;
  /** Nulo enquanto a pipeline não gravou o limite */
  limite!: LimiteDistritoDto | null;
  /** População residente, Censo 2022 (PR-030); nula sem dado */
  populacao!: number | null;
  /**
   * Maior acumulado de 24 h entre os pluviômetros do distrito (DEC-034).
   * Nulo sem leitura na janela, inclusive no distrito sem pluviômetro
   * (DEC-049): o campo pluviometros diz qual dos dois casos é.
   */
  chuva_24h_mm!: number | null;
  /** Pluviômetros do Cemaden com leitura no distrito nos últimos 7 dias */
  pluviometros!: number;
  /** Maior nível entre os alertas ativos do próprio distrito (DEC-029) */
  alerta_nivel!: NivelAlerta | null;
  /** Posição entre as áreas prioritárias (RN-017); nula se não é prioritário */
  prioridade!: number | null;
}

export class AreaRiscoDto {
  id!: number;
  territorio!: string;
  bairro!: string;
  localidade!: string;
  endereco!: string;
  descricao!: string;
  /** 1 a 4; nulo em ponto de lona, deslizamento ou não informado */
  nivel!: number | null;
  latitude!: number;
  longitude!: number;
}

export class MapaResponseDto {
  distritos!: DistritoMapaDto[];
  areas_risco!: AreaRiscoDto[];
  /** Última atualização das fontes do mapa (RN-007) */
  fontes!: FonteStatusResponseDto[];
}

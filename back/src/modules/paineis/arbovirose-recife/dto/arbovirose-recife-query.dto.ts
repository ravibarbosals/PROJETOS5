import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { AgravoInfoDengue } from '@/modules/paineis/arbovirose-recife/enums/agravo-infodengue.enum';

// MOD-005: filtros do GET /arboviroses/recife.
export class ArboviroseRecifeQueryDto {
  /** Ano da semana epidemiológica; padrão: o último ano com dado */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Ano inválido' })
  @Min(2000, { message: 'Ano inválido' })
  @Max(2100, { message: 'Ano inválido' })
  ano?: number;

  @IsOptional()
  @IsEnum(AgravoInfoDengue, { message: 'Indicador inválido' })
  indicador?: AgravoInfoDengue;
}

import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ArboviroseRecifeQueryDto } from '@/modules/paineis/arbovirose-recife/dto/arbovirose-recife-query.dto';
import { ArboviroseRecifeResponseDto } from '@/modules/paineis/arbovirose-recife/dto/arbovirose-recife-response.dto';

// Só leitura sobre o schema gold, gravado pela pipeline (PR-007, DEC-047).
@Injectable()
export class ArboviroseRecifeService {
  constructor(private readonly dataSource: DataSource) {}

  async listar(
    filtros: ArboviroseRecifeQueryDto,
  ): Promise<ArboviroseRecifeResponseDto[]> {
    const ano = filtros.ano ?? (await this.ultimoAno(filtros));
    if (ano === null) return [];

    // numeric chega do pg como string e date como Date local: os casts
    // devolvem número e o dia como texto.
    return this.dataSource.query<ArboviroseRecifeResponseDto[]>(
      `SELECT a.indicador, a.periodo,
              to_char(a.inicio_semana, 'YYYY-MM-DD') AS inicio_semana,
              a.casos, a.casos_estimados::float8 AS casos_estimados,
              a.casos_estimados_min, a.casos_estimados_max,
              a.nivel::int AS nivel, a.rt::float8 AS rt, a.fonte,
              s.ultima_atualizacao AS fonte_atualizada_em
       FROM gold.arbovirose_recife a
       LEFT JOIN gold.fonte_status s ON s.fonte = a.fonte
       WHERE a.periodo LIKE $1
         AND ($2::text IS NULL OR a.indicador = $2)
       ORDER BY a.periodo, a.indicador`,
      [`${ano}-SE%`, filtros.indicador ?? null],
    );
  }

  // Sem ano, vale o último que existe (em janeiro, o ano novo pode ainda não
  // ter semana).
  private async ultimoAno(
    filtros: ArboviroseRecifeQueryDto,
  ): Promise<number | null> {
    const [{ ano }] = await this.dataSource.query<{ ano: number | null }[]>(
      `SELECT max(left(periodo, 4))::int AS ano
       FROM gold.arbovirose_recife
       WHERE ($1::text IS NULL OR indicador = $1)`,
      [filtros.indicador ?? null],
    );
    return ano;
  }
}

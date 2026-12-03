import type { DataSource } from 'typeorm';
import { AgravoInfoDengue } from '@/modules/paineis/arbovirose-recife/enums/agravo-infodengue.enum';
import { ArboviroseRecifeService } from '@/modules/paineis/arbovirose-recife/services/arbovirose-recife.service';

function setup(ultimoAno: number | null) {
  const query = jest
    .fn()
    .mockImplementation((sql: string) =>
      Promise.resolve(sql.includes('max(') ? [{ ano: ultimoAno }] : []),
    );
  const service = new ArboviroseRecifeService({
    query,
  } as unknown as DataSource);
  return { service, query };
}

describe('ArboviroseRecifeService', () => {
  it('uses the last year with data for the disease when none is given', async () => {
    const { service, query } = setup(2026);

    await service.listar({ indicador: AgravoInfoDengue.Chikungunya });

    expect(query).toHaveBeenNthCalledWith(1, expect.any(String), [
      'chikungunya',
    ]);
    expect(query).toHaveBeenLastCalledWith(expect.any(String), [
      '2026-SE%',
      'chikungunya',
    ]);
  });

  it('answers an empty list when the gold has no data', async () => {
    const { service, query } = setup(null);

    expect(await service.listar({})).toEqual([]);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('skips the year lookup when the year is given', async () => {
    const { service, query } = setup(2026);

    await service.listar({ ano: 2024 });

    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(expect.any(String), ['2024-SE%', null]);
  });
});

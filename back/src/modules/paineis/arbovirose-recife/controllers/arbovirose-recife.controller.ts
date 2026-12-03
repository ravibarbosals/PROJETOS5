import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ArboviroseRecifeQueryDto } from '@/modules/paineis/arbovirose-recife/dto/arbovirose-recife-query.dto';
import { ArboviroseRecifeResponseDto } from '@/modules/paineis/arbovirose-recife/dto/arbovirose-recife-response.dto';
import { ArboviroseRecifeService } from '@/modules/paineis/arbovirose-recife/services/arbovirose-recife.service';

@ApiTags('paineis')
@ApiBearerAuth()
@Controller('arboviroses')
export class ArboviroseRecifeController {
  constructor(private readonly arboviroses: ArboviroseRecifeService) {}

  // PER-010, como o GET /indicadores: todo papel logado. Dado semanal: o
  // navegador pode reusar por 5 minutos; "private" porque exige login.
  @Get('recife')
  @Header('Cache-Control', 'private, max-age=300')
  listar(
    @Query() filtros: ArboviroseRecifeQueryDto,
  ): Promise<ArboviroseRecifeResponseDto[]> {
    return this.arboviroses.listar(filtros);
  }
}

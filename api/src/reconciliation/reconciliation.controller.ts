import { Controller, Get } from '@nestjs/common';
import { ReconciliationService } from './reconciliation.service.js';

// Read-only on purpose: fixing a mismatch needs a person to find its cause.
@Controller('reconciliation')
export class ReconciliationController {
  constructor(private readonly reconciliation: ReconciliationService) {}

  @Get()
  check() {
    return this.reconciliation.check();
  }
}

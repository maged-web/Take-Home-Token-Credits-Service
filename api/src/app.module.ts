import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CreditsModule } from './credits/credits.module.js';
import { createDataSourceOptions } from './database/data-source.js';
import { ReconciliationModule } from './reconciliation/reconciliation.module.js';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({ useFactory: () => createDataSourceOptions() }),
    CreditsModule,
    ReconciliationModule,
  ],
})
export class AppModule {}

import { Global, Module } from '@nestjs/common';
import { CLOCK_PROVIDER, SystemClockProvider } from '../clock/clock.provider';
import { CONTRACT_MUTATION_LOCK } from '../lock/contract-lock.port';
import { InMemoryContractLockService } from '../lock/in-memory-contract-lock.service';
import { JsonFileStoreService } from './json-file-store.service';

@Global()
@Module({
  providers: [
    SystemClockProvider,
    {
      provide: CONTRACT_MUTATION_LOCK,
      useClass: InMemoryContractLockService,
    },
    JsonFileStoreService,
  ],
  exports: [CLOCK_PROVIDER, CONTRACT_MUTATION_LOCK, JsonFileStoreService],
})
export class PersistenceModule {}

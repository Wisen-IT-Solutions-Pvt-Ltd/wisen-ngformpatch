import { provideZonelessChangeDetection, type ApplicationConfig } from '@angular/core';
import { provideFormPatch } from 'wisen-ngformpatch';

export const appConfig: ApplicationConfig = {
  providers: [provideZonelessChangeDetection(), provideFormPatch({ maxDepth: 20 })],
};

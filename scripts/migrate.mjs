import {runMigrations,databasePath} from './sqlite.mjs';
runMigrations();console.log('Banco local atualizado: '+databasePath());

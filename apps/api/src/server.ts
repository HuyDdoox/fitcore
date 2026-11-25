import { app } from './app.js';
import { env } from './config/env.js';
import { API_PREFIX } from './config/constants.js';

app.listen(env.PORT, () => {
  console.log('====================================================');
  console.log(`🚀 [GymPilot API] Server running at http://localhost:${env.PORT}`);
  console.log(`🌱 [Environment] ${env.NODE_ENV}`);
  console.log(`🔗 [Client URL]  ${env.CLIENT_URL}`);
  console.log('----------------------------------------------------');
  console.log('📡 [Available Endpoints]:');
  console.log(`   • GET  /                                (API Directory)`);
  console.log(`   • GET  ${API_PREFIX}/health                  (Health Check)`);
  console.log(`   • POST ${API_PREFIX}/auth/login              (Login)`);
  console.log(`   • POST ${API_PREFIX}/auth/register           (Register)`);
  console.log(`   • POST ${API_PREFIX}/auth/refresh-token      (Refresh JWT)`);
  console.log(`   • GET  ${API_PREFIX}/members                 (List Members)`);
  console.log(`   • POST ${API_PREFIX}/members                 (Create Member)`);
  console.log(`   • POST ${API_PREFIX}/members/import-csv      (Import CSV)`);
  console.log(`   • GET  ${API_PREFIX}/plans                   (List Plans)`);
  console.log(`   • POST ${API_PREFIX}/plans                   (Create Plan)`);
  console.log('====================================================');
});

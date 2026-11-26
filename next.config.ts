import type {NextConfig} from 'next';
const config:NextConfig={distDir:process.env.CASTELINHO_DIST_DIR||'.next',serverExternalPackages:['node:sqlite'],poweredByHeader:false,...(process.env.CASTELINHO_LOCAL_BUILD==='1'?{cleanDistDir:false,experimental:{webpackBuildWorker:false,workerThreads:true,cpus:1}}:{})};
export default config;

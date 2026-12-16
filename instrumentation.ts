export async function register(){
  if(process.env.NEXT_RUNTIME==='nodejs'){
    const {startPrintWorker}=await import('./lib/printing');
    startPrintWorker();
  }
}

/** Milliseconds this thread has actually run. A budget measured with it holds on a busy machine, where the
    wall clock also counts the time the scheduler gave to somebody else. */
export function cpuNow() {
  const {user,system}=process.threadCpuUsage?.() ?? process.cpuUsage();
  return (user+system)/1000;
}

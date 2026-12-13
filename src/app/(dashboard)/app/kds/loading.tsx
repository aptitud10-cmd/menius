/** Esqueleto de la página Cocina del panel: título, dos tarjetas y los pasos. */
export default function KitchenHubLoading() {
  return (
    <div className="max-w-3xl mx-auto space-y-8 animate-pulse">
      <div>
        <div className="h-7 w-40 bg-gray-100 rounded-lg" />
        <div className="h-4 w-80 max-w-full bg-gray-100 rounded-lg mt-2" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[0, 1].map((i) => (
          <div key={i} className="dash-card p-6 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-gray-100" />
            <div className="h-5 w-40 bg-gray-100 rounded-sm" />
            <div className="h-4 w-full bg-gray-100 rounded-sm" />
            <div className="h-4 w-3/4 bg-gray-100 rounded-sm" />
            <div className="h-11 w-full bg-gray-100 rounded-xl" />
          </div>
        ))}
      </div>
      <div className="dash-card p-6 space-y-4">
        <div className="h-5 w-56 bg-gray-100 rounded-sm" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-4 w-full bg-gray-100 rounded-sm" />
        ))}
      </div>
    </div>
  );
}

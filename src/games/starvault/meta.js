export const meta = {
  title:"Starvault", creator:"Arcade Studio",
  models:["GPT-6.3 Astra"], tools:["Codex","T3 Code","BotBento"],
  tagline:"Ride the orbital rails.",
  description:"Pilot the Valkyrie Pod above a ringed giant. Drift between three magnetic lanes, thread plasma hoops and spend their charge on a final sprint.",
  accent:"#bbff19", assetName:"Valkyrie Pod",
  assetDescription:"A ceramic orbital racer with a smoked obsidian canopy, twin stabilizer blades and cyan ion drives. Repaint the blade shells and engine collars together.",
  primaryLabel:"Speed", secondaryLabel:"Plasma", action:"Boost", alt:"Brake", throttle:"up",
  controls:[
    {keys:"← → / A D",label:"Drift between magnetic lanes"},
    {keys:"↑ / W",label:"Accelerate"},
    {keys:"Space",label:"Burn plasma"},
    {keys:"Shift / ↓",label:"Airbrake to stop a slide"},
  ],
  objective:"Cross 4 km in 100 seconds. Release steering to lock onto a lane. Thread lime rings to recharge.",
  scoring:"1 per metre, 150 per ring times your streak up to 6× and 60 per whole second left at the finish. A miss clears the streak.",
};

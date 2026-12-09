const mongoose = require('mongoose');
const RouteStatus = require('./models/RouteStatus');
require('dotenv').config();

const sriLankaRoutes = [];

async function seedRouteStatus() {
  try {
    // Connect to MongoDB
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/disaster_response', {
      useNewUrlParser: true,
      useUnifiedTopology: true
    });

    console.log('✅ Connected to MongoDB');

    if (sriLankaRoutes.length === 0) {
      console.log('No route data available yet');
      return;
    }

    // Clear existing route status data
    await RouteStatus.deleteMany({});
    console.log('🗑️  Cleared existing route status data');

    // Insert seed data
    const result = await RouteStatus.insertMany(sriLankaRoutes);
    console.log(`✅ Successfully seeded ${result.length} routes`);

    // Display summary
    console.log('\n📊 Route Status Summary:');
    console.log(`- Total Routes: ${result.length}`);
    console.log(`- Open: ${result.filter(r => r.status === 'open').length}`);
    console.log(`- Partially Blocked: ${result.filter(r => r.status === 'partially_blocked').length}`);
    console.log(`- Hazardous: ${result.filter(r => r.status === 'hazardous').length}`);
    console.log(`- Blocked: ${result.filter(r => r.status === 'blocked').length}`);

    console.log('\n🛣️  Routes seeded:');
    result.forEach(route => {
      console.log(`   - ${route.route_name} (${route.route_id}): ${route.status.toUpperCase()}`);
    });

  } catch (error) {
    console.error('❌ Error seeding route status:', error);
  } finally {
    await mongoose.connection.close();
    console.log('\n✅ Database connection closed');
  }
}

// Run the seed function
seedRouteStatus();

import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import API_BASE_URL from '../config';

const TYPE_BADGES = {
  sell: { label: 'Sell', backgroundColor: '#e8f5e9', color: '#2e7d32' },
  donate: { label: 'Donate', backgroundColor: '#e3f2fd', color: '#1565c0' },
  exchange: { label: 'Exchange', backgroundColor: '#f3e5f5', color: '#7b1fa2' },
};

function MyOrders() {
  const [orders, setOrders] = useState([]);
  const [receivedOrders, setReceivedOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchJson = async (url, token) => {
      const response = await fetch(`${API_BASE_URL}${url}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) {
        localStorage.removeItem('token');
        localStorage.removeItem('userId');
        window.location.href = '/login';
        return null;
      }
      const data = await response.json().catch(() => []);
      if (!response.ok) {
        throw new Error(data.message || data.error || 'Failed to load your orders');
      }
      return Array.isArray(data) ? data : [];
    };

    const fetchOrders = async () => {
      const token = localStorage.getItem('token');
      if (!token) {
        window.location.href = '/login';
        return;
      }

      try {
        const [mine, received] = await Promise.all([
          fetchJson('/api/orders', token),
          fetchJson('/api/orders/received', token),
        ]);
        if (mine === null || received === null) return; // redirected to login
        setOrders(mine);
        setReceivedOrders(received);
      } catch (err) {
        console.error('Error fetching orders:', err);
        setError(err.message || 'Failed to load your orders. Please try again.');
      } finally {
        setLoading(false);
      }
    };

    fetchOrders();
  }, []);

  const getItemDetails = (order) => {
    const populated = order.itemId && typeof order.itemId === 'object' ? order.itemId : null;
    return {
      title: order.itemTitle || populated?.title || 'Unknown item',
      price: typeof order.itemPrice === 'number' ? order.itemPrice : populated?.price,
      imageUrl: order.itemImageUrl || populated?.imageUrl || '',
      wasteCategory: populated?.wasteCategory || '',
      listingType: order.itemListingType || populated?.listingType || 'sell',
    };
  };

  const renderOrderCard = (order, mode) => {
    const item = getItemDetails(order);
    const badge = TYPE_BADGES[item.listingType] || TYPE_BADGES.sell;
    const buyer = order.userId && typeof order.userId === 'object' ? order.userId : null;

    return (
      <div
        key={order._id}
        style={{
          display: 'flex',
          gap: '16px',
          alignItems: 'center',
          background: '#fff',
          borderRadius: '10px',
          padding: '14px 18px',
          boxShadow: '0 2px 6px rgba(0,0,0,0.08)',
          flexWrap: 'wrap',
        }}
      >
        {item.imageUrl ? (
          <img
            src={item.imageUrl}
            alt={item.title}
            style={{ width: '84px', height: '84px', objectFit: 'cover', borderRadius: '8px' }}
            onError={(e) => {
              e.target.onerror = null;
              e.target.style.display = 'none';
            }}
          />
        ) : (
          <div
            style={{
              width: '84px',
              height: '84px',
              borderRadius: '8px',
              background: 'linear-gradient(135deg, #2e7d32 0%, #4caf50 100%)',
              color: '#fff',
              fontSize: '2rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            ♻️
          </div>
        )}

        <div style={{ flex: '1 1 220px', minWidth: '200px' }}>
          <h3 style={{ margin: '0 0 4px 0' }}>{item.title}</h3>
          <div style={{ color: '#558b2f', fontSize: '0.9rem' }}>
            {typeof item.price === 'number' ? (item.price === 0 ? 'FREE' : `₹${item.price}`) : ''}
            {item.wasteCategory ? ` · ${item.wasteCategory}` : ''}
          </div>
          {mode === 'seller' && (
            <div style={{ color: '#666', fontSize: '0.9rem' }}>
              Buyer: {buyer?.email || 'Unknown buyer'}
            </div>
          )}
          <div style={{ color: '#666', fontSize: '0.9rem' }}>
            {mode === 'seller' ? 'Deliver to: ' : 'Delivery address: '}
            {order.deliveryAddress}
          </div>
        </div>

        <div style={{ textAlign: 'right', minWidth: '150px' }}>
          <span
            style={{
              display: 'inline-block',
              backgroundColor: badge.backgroundColor,
              color: badge.color,
              padding: '4px 10px',
              borderRadius: '12px',
              fontSize: '0.85rem',
              fontWeight: 'bold',
              marginRight: '6px',
            }}
          >
            {badge.label}
          </span>
          <span
            style={{
              display: 'inline-block',
              backgroundColor: '#fff8e1',
              color: '#ef6c00',
              padding: '4px 10px',
              borderRadius: '12px',
              fontSize: '0.85rem',
              fontWeight: 'bold',
              textTransform: 'capitalize',
            }}
          >
            {order.status || 'placed'}
          </span>
          <div style={{ color: '#888', fontSize: '0.85rem', marginTop: '6px' }}>
            {order.orderDate ? new Date(order.orderDate).toLocaleString() : ''}
          </div>
        </div>
      </div>
    );
  };

  const renderSection = (title, subtitle, list, emptyText, mode) => (
    <section style={{ marginBottom: '36px' }}>
      <h2 style={{ color: '#2e7d32', margin: '0 0 4px 0' }}>
        {title} <span style={{ color: '#888', fontSize: '0.9rem' }}>({list.length})</span>
      </h2>
      <p style={{ color: '#666', margin: '0 0 14px 0' }}>{subtitle}</p>
      {list.length === 0 ? (
        <p style={{ color: '#558b2f' }}>{emptyText}</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {list.map((order) => renderOrderCard(order, mode))}
        </div>
      )}
    </section>
  );

  if (loading) {
    return (
      <div className="page-background">
        <div className="page-header">
          <h1>📦 My Orders</h1>
          <p>Loading your orders...</p>
        </div>
      </div>
    );
  }

  const purchases = orders.filter((o) => getItemDetails(o).listingType === 'sell');
  const donationsAndExchange = orders.filter((o) => getItemDetails(o).listingType !== 'sell');

  return (
    <div className="page-background">
      <div className="page-header">
        <h1>📦 My Orders</h1>
        <p>Your purchases, claimed donations, exchanges, and orders on your listings</p>
      </div>

      <div className="content-wrapper">
        {error && <div className="error-message">{error}</div>}

        {!error && (
          <>
            {renderSection(
              '🛒 My Purchases',
              'Items you bought from the marketplace',
              purchases,
              'No purchases yet. ',
              'buyer'
            )}

            {renderSection(
              '🎁 Donations & Exchange',
              'Free items you claimed and exchanges you requested',
              donationsAndExchange,
              'No donations or exchanges claimed yet.',
              'buyer'
            )}

            {renderSection(
              '🏷️ Selling — Orders on Your Listings',
              'Orders other people placed on items you listed (sell, donate, or exchange)',
              receivedOrders,
              'No one has ordered your listings yet. List an item from the Sell Items page!',
              'seller'
            )}

            {orders.length === 0 && receivedOrders.length === 0 && (
              <Link to="/marketplace" style={{ color: '#2e7d32', fontWeight: 'bold' }}>
                Browse the Marketplace
              </Link>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default MyOrders;

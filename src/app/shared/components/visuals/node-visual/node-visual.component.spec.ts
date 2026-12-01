import { NodeVisualComponent } from './node-visual.component';

describe('NodeVisualComponent', () => {
  let component: NodeVisualComponent;
  let routerSpy: jasmine.SpyObj<any>;

  beforeEach(() => {
    routerSpy = jasmine.createSpyObj('Router', ['navigate']);
    component = new NodeVisualComponent(routerSpy);
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('togglePopover', () => {
    it('calls onSelect, then opens a closed popover when popovers are enabled', () => {
      const onSelect = jasmine.createSpy('onSelect');
      component.node = { popover: { enablePopover: true, onSelect } } as any;
      const popover = jasmine.createSpyObj('NgbPopover', ['isOpen', 'open', 'close']);
      popover.isOpen.and.returnValue(false);

      component.togglePopover(popover);

      expect(onSelect).toHaveBeenCalled();
      expect(popover.open).toHaveBeenCalled();
      expect(popover.close).not.toHaveBeenCalled();
    });

    it('closes an open popover when popovers are enabled', () => {
      component.node = { popover: { enablePopover: true } } as any;
      const popover = jasmine.createSpyObj('NgbPopover', ['isOpen', 'open', 'close']);
      popover.isOpen.and.returnValue(true);

      component.togglePopover(popover);

      expect(popover.close).toHaveBeenCalled();
      expect(popover.open).not.toHaveBeenCalled();
    });

    it('closes an open popover when popovers are disabled, without opening it', () => {
      component.node = { popover: { enablePopover: false } } as any;
      const popover = jasmine.createSpyObj('NgbPopover', ['isOpen', 'open', 'close']);
      popover.isOpen.and.returnValue(true);

      component.togglePopover(popover);

      expect(popover.close).toHaveBeenCalled();
      expect(popover.open).not.toHaveBeenCalled();
    });

    it('does nothing when popovers are disabled and already closed', () => {
      component.node = { popover: { enablePopover: false } } as any;
      const popover = jasmine.createSpyObj('NgbPopover', ['isOpen', 'open', 'close']);
      popover.isOpen.and.returnValue(false);

      component.togglePopover(popover);

      expect(popover.close).not.toHaveBeenCalled();
      expect(popover.open).not.toHaveBeenCalled();
    });

    it('tolerates a missing onSelect callback', () => {
      component.node = { popover: { enablePopover: false } } as any;
      const popover = jasmine.createSpyObj('NgbPopover', ['isOpen', 'open', 'close']);
      popover.isOpen.and.returnValue(false);
      expect(() => component.togglePopover(popover)).not.toThrow();
    });
  });

  describe('onExpand', () => {
    it('closes the popover and calls onExpand', () => {
      const onExpand = jasmine.createSpy('onExpand');
      component.node = { popover: { onExpand } } as any;
      const popover = jasmine.createSpyObj('NgbPopover', ['close']);

      component.onExpand(popover);

      expect(popover.close).toHaveBeenCalled();
      expect(onExpand).toHaveBeenCalled();
    });

    it('tolerates a missing onExpand callback', () => {
      component.node = { popover: {} } as any;
      const popover = jasmine.createSpyObj('NgbPopover', ['close']);
      expect(() => component.onExpand(popover)).not.toThrow();
    });
  });

  it('navigate routes to the author page for this node', () => {
    component.node = { id: 'n-1' } as any;
    component.navigate();
    expect(routerSpy.navigate).toHaveBeenCalledWith(['author', 'n-1']);
  });

  describe('labelVisible', () => {
    const make = (over: any) => ({ showLabel: false, isSelected: false, hovered: false, ...over });

    it('hides the label when not labelled, selected or hovered', () => {
      component.node = make({}) as any;
      expect(component.labelVisible).toBeFalse();
    });

    it('shows the label when labelled, selected or hovered', () => {
      component.node = make({ showLabel: true }) as any;
      expect(component.labelVisible).toBeTrue();
      component.node = make({ isSelected: true }) as any;
      expect(component.labelVisible).toBeTrue();
      component.node = make({ hovered: true }) as any;
      expect(component.labelVisible).toBeTrue();
    });

    it('setHovered toggles the hovered flag', () => {
      component.node = make({}) as any;
      component.setHovered(true);
      expect(component.node.hovered).toBeTrue();
    });
  });

  describe('labelY', () => {
    it('centres the label inside the circle by default', () => {
      component.node = { labelBelow: false, r: 10, labelSize: 11 } as any;
      expect(component.labelY).toBe(0);
    });

    it('places the label just under the circle when labelBelow is set', () => {
      component.node = { labelBelow: true, r: 10, labelSize: 11 } as any;
      expect(component.labelY).toBeCloseTo(20.6, 5);
    });
  });

  describe('radial labels', () => {
    it('has no transform or anchor without labelAngle', () => {
      component.node = { r: 10 } as any;
      expect(component.labelTransform).toBeNull();
      expect(component.labelAnchor).toBeNull();
    });

    it('points right-half labels outwards from the circle edge', () => {
      component.node = { r: 10, labelAngle: 0 } as any;
      expect(component.labelTransform).toBe('rotate(0) translate(14,0)');
      expect(component.labelAnchor).toBe('start');
    });

    it('flips left-half labels so they are not upside down', () => {
      component.node = { r: 10, labelAngle: Math.PI } as any;
      expect(component.labelTransform).toBe('rotate(360) translate(-14,0)');
      expect(component.labelAnchor).toBe('end');
    });
  });

  describe('labelRows', () => {
    it('is null without labelLines', () => {
      component.node = { labelSize: 10 } as any;
      expect(component.labelRows).toBeNull();
    });

    it('centres the rows vertically on the circle', () => {
      component.node = { labelSize: 10, labelLines: ['Pablo', 'Venegas'] } as any;
      const rows = component.labelRows!;
      expect(rows.map((r) => r.text)).toEqual(['Pablo', 'Venegas']);
      expect(rows[0].y).toBeCloseTo(-5.5, 5);
      expect(rows[1].y).toBeCloseTo(5.5, 5);
    });
  });
});
